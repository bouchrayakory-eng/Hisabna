"use client";

import type { Session } from "@supabase/supabase-js";
import { useCallback, useEffect, useState, type ReactNode } from "react";
import { getDb } from "@/lib/offline/db";
import { setSetting } from "@/lib/offline/settings";
import type { SyncTransport } from "@/lib/offline/sync";
import { createSupabaseTransport } from "@/lib/offline/syncTransport";
import { createSupabasePuller } from "@/lib/supabase/pull";
import {
  claimSyncOwner,
  clearActiveStore,
  discardLocalData,
  hasCachedStore,
  isKeepLocal,
  resolveActiveStoreDetailed,
  revalidateActiveStore,
  setKeepLocal,
} from "@/lib/supabase/activeStore";
import { flushAuditRemote } from "@/lib/supabase/auditSync";
import { getSupabase } from "@/lib/supabase/client";
import { ensureStore } from "@/lib/supabase/ensureStore";
import { SyncProvider, type AuthState, type StoreIssue } from "./sync-context";

type Gate = {
  auth: AuthState;
  key?: string;
  transport?: SyncTransport;
  storeIssue?: StoreIssue;
  /** Tienda activa de la sesión en curso (para resolver un conflicto). */
  userId?: string;
  storeId?: string;
};

/**
 * Pasa el transporte a SyncProvider SOLO con sesión + tienda activa (y dueña de los datos locales).
 * Mientras tanto (o sin sesión / sin red / sin variables) el provider funciona en modo local:
 * no hay errores ni cambios visibles hasta que el estado de sesión está resuelto.
 */
export function SyncGate({ children }: { children: ReactNode }) {
  const [gate, setGate] = useState<Gate>({ auth: "unknown" });
  // Hay tienda en caché: se anticipa el botón "Sincronizar" (deshabilitado) mientras se resuelve la sesión.
  // Se lee en el efecto (no en el render) para no romper la hidratación.
  const [expectSync, setExpectSync] = useState(false);
  // Cambiar el nonce vuelve a evaluar sesión/tienda (reintentar, o tras resolver un conflicto).
  const [nonce, setNonce] = useState(0);

  useEffect(() => {
    setExpectSync(hasCachedStore(localStorage));
    const sb = getSupabase();
    if (!sb) {
      setGate({ auth: "unconfigured" });
      return;
    }
    let cancelled = false;

    const apply = async (session: Session | null) => {
      if (!session) {
        clearActiveStore(localStorage);
        if (!cancelled) {
          setExpectSync(false);
          setGate({ auth: "signed_out" });
        }
        return;
      }
      const userId = session.user.id;
      const listStores = async (uid: string) => {
        const { data, error } = await sb.from("stores").select("id").eq("owner_id", uid).order("created_at").limit(1);
        if (error) throw new Error(error.message);
        return data.map((r) => r.id as string);
      };
      const res = await resolveActiveStoreDetailed(userId, localStorage, listStores);
      if (cancelled) return;
      if (res.kind === "none") {
        // Sesión válida pero sin fila en stores: informar en vez de quedarse en silencio.
        setExpectSync(false);
        setGate({ auth: "signed_in", userId, storeIssue: "no_store" });
        return;
      }
      if (res.kind === "unavailable") {
        setGate({ auth: "signed_in", userId });
        return;
      }
      const { storeId } = res;
      // La caché permite arrancar offline, pero no es la verdad: con red se contrasta con el servidor en segundo plano.
      // Si estaba obsoleta se corrige y se vuelve a resolver (nunca se sincroniza contra una tienda equivocada).
      if (navigator.onLine) {
        void revalidateActiveStore(userId, localStorage, listStores).then((r) => {
          if (r === "changed" && !cancelled) setNonce((n) => n + 1);
        });
      }
      if (!(await claimSyncOwner(getDb(), storeId))) {
        if (cancelled) return;
        setExpectSync(false);
        setGate({
          auth: "signed_in",
          userId,
          storeId,
          storeIssue: isKeepLocal(localStorage, userId, storeId) ? "local_only" : "store_conflict",
        });
        return;
      }
      if (cancelled) return;
      // bankily_phone de la tienda activa -> ajustes locales (uso offline). Mejor esfuerzo: sin red o sin
      // columna se conserva el valor previo.
      void sb
        .from("stores")
        .select("bankily_phone")
        .eq("id", storeId)
        .maybeSingle()
        .then(({ data, error }) => {
          if (!error && data) void setSetting("bankilyPhone", ((data as { bankily_phone: string | null }).bankily_phone ?? "").trim());
        });
      const key = `${userId}:${storeId}`;
      // Misma sesión/tienda (p. ej. TOKEN_REFRESHED): conservar el transporte para no reiniciar el motor.
      setGate((prev) => (prev.key === key ? prev : { auth: "signed_in", key, userId, storeId, transport: { ...createSupabaseTransport(sb, storeId), pull: createSupabasePuller(sb, storeId) } }));
    };

    sb.auth
      .getSession()
      .then(({ data }) => apply(data.session))
      .catch(() => {}); // sin red al arrancar: seguimos en 'unknown' (modo local, sin UI de sesión)
    const { data: sub } = sb.auth.onAuthStateChange((_event, session) => {
      // No llamar a supabase dentro del callback (bloquea el cliente): diferir.
      setTimeout(() => void apply(session), 0);
    });
    return () => {
      cancelled = true;
      sub.subscription.unsubscribe();
    };
  }, [nonce]);

  // Registros de auditoría hechos offline (o sin tienda resuelta): se suben al haber sesión+tienda y al recuperar red.
  const auditKey = gate.key;
  useEffect(() => {
    if (!auditKey) return;
    void flushAuditRemote();
    const onOnline = () => void flushAuditRemote();
    window.addEventListener("online", onOnline);
    return () => window.removeEventListener("online", onOnline);
  }, [auditKey]);

  const { userId, storeId } = gate;
  const keepLocal = useCallback(() => {
    if (!userId || !storeId) return;
    setKeepLocal(localStorage, userId, storeId);
    setGate((g) => (g.storeIssue === "store_conflict" ? { ...g, storeIssue: "local_only" } : g));
  }, [userId, storeId]);
  const discardLocal = useCallback(async () => {
    if (!storeId) return;
    await discardLocalData(getDb(), storeId); // si falla, lanza y el aviso sigue visible
    setNonce((n) => n + 1);
  }, [storeId]);
  const retryStore = useCallback(() => setNonce((n) => n + 1), []);
  // Acción explícita del usuario (botón "Crear mi tienda"); si falla lanza y la UI lo muestra. Sin reintentos.
  const createStore = useCallback(async () => {
    const sb = getSupabase();
    if (!sb || !userId) throw new Error("no_session");
    const shopName = (await getDb().settings.get("shopName"))?.value ?? "";
    await ensureStore(userId, shopName, {
      listIds: async (uid) => {
        const { data, error } = await sb.from("stores").select("id").eq("owner_id", uid).limit(1);
        if (error) throw new Error(error.message);
        return data.map((r) => r.id as string);
      },
      insert: async (row) => {
        const { error } = await sb.from("stores").insert(row);
        if (error) throw new Error(error.message);
      },
    });
    setNonce((n) => n + 1); // vuelve a resolver la tienda y arranca la sincronización
  }, [userId]);

  return (
    <SyncProvider
      auth={gate.auth}
      expectSync={expectSync}
      storeIssue={gate.storeIssue ?? null}
      onKeepLocal={keepLocal}
      onDiscardLocal={discardLocal}
      onRetryStore={retryStore}
      onCreateStore={createStore}
      {...(gate.transport ? { transport: gate.transport } : {})}
    >
      {children}
    </SyncProvider>
  );
}
