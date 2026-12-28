"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { getDb, watch } from "@/lib/offline/db";
import { createSyncEngine, type SyncTransport } from "@/lib/offline/sync";

export type AuthState = "unknown" | "unconfigured" | "signed_out" | "signed_in";

/**
 * Estado de la tienda cuando hay sesión pero NO se sincroniza:
 * - no_store: el usuario no tiene fila en stores.
 * - store_conflict: los datos locales son de otra tienda (hay que decidir).
 * - local_only: el usuario eligió mantener en local el conflicto.
 */
export type StoreIssue = "no_store" | "store_conflict" | "local_only";

type SyncState = {
  storeIssue: StoreIssue | null;
  /** Hay tienda activa en caché pero la sesión aún se resuelve: el botón se reserva (deshabilitado). */
  expectSync: boolean;
  keepLocal: () => void;
  discardLocal: () => Promise<void>;
  retryStore: () => void;
  /** Crea/vincula la tienda del usuario actual (acción explícita). Lanza si falla. */
  createStore: () => Promise<void>;
  /** 'signed_out' solo cuando Supabase está configurado y se comprobó que no hay sesión. */
  auth: AuthState;
  online: boolean;
  /** Operaciones locales aún no enviadas al servidor. */
  pending: number;
  setPending: (n: number) => void;
  /** Elementos en conflicto (needs_review): se conservan localmente y esperan revisión. */
  conflicts: number;
  syncing: boolean;
  /** Hay transporte configurado: sin él la cola solo se acumula localmente. */
  canSync: boolean;
  syncNow: () => void;
  /** Sincroniza y ESPERA el resultado (p. ej. antes de cerrar sesión). Sin transporte o sin red no hace nada. */
  flush: () => Promise<void>;
};

const SyncContext = createContext<SyncState | null>(null);

function subscribe(cb: () => void) {
  window.addEventListener("online", cb);
  window.addEventListener("offline", cb);
  return () => {
    window.removeEventListener("online", cb);
    window.removeEventListener("offline", cb);
  };
}

export function SyncProvider({
  children,
  transport,
  auth = "unknown",
  storeIssue = null,
  expectSync = false,
  onKeepLocal = () => {},
  onDiscardLocal = async () => {},
  onRetryStore = () => {},
  onCreateStore = async () => {},
}: {
  children: React.ReactNode;
  transport?: SyncTransport;
  auth?: AuthState;
  storeIssue?: StoreIssue | null;
  expectSync?: boolean;
  onKeepLocal?: () => void;
  onDiscardLocal?: () => Promise<void>;
  onRetryStore?: () => void;
  onCreateStore?: () => Promise<void>;
}) {
  const online = useSyncExternalStore(
    subscribe,
    () => navigator.onLine,
    () => true, // SSR: asumir online para no flashear "Offline"
  );
  const [pending, setPendingState] = useState(0);
  const [conflicts, setConflicts] = useState(0);
  const [syncing, setSyncing] = useState(false);
  const setPending = useCallback((n: number) => setPendingState(Math.max(0, n)), []);
  // Refleja la cola local en el indicador global (los 'synced' no cuentan).
  useEffect(() => watch(() => getDb().sync_queue.where("status").anyOf("pending", "syncing").count(), setPending), [setPending]);
  useEffect(() => watch(() => getDb().sync_queue.where("status").equals("conflict").count(), setConflicts), []);

  const engine = useMemo(() => (transport ? createSyncEngine({ transport }) : null), [transport]);
  // online / visibilitychange / reintentos programados los gestiona engine.start().
  useEffect(() => {
    if (!engine) return;
    const off = engine.subscribe(setSyncing);
    const stop = engine.start();
    return () => {
      stop();
      off();
    };
  }, [engine]);
  const syncNow = useCallback(() => {
    if (engine && navigator.onLine) void engine.syncNow().catch(() => {});
  }, [engine]);

  const flush = useCallback(async () => {
    if (engine && navigator.onLine) await engine.syncNow().catch(() => {});
  }, [engine]);

  const value = useMemo(
    () => ({
      auth,
      online,
      pending,
      setPending,
      conflicts,
      syncing,
      canSync: engine !== null,
      syncNow,
      flush,
      storeIssue,
      expectSync,
      keepLocal: onKeepLocal,
      discardLocal: onDiscardLocal,
      retryStore: onRetryStore,
      createStore: onCreateStore,
    }),
    [auth, online, pending, setPending, conflicts, syncing, engine, syncNow, flush, storeIssue, expectSync, onKeepLocal, onDiscardLocal, onRetryStore, onCreateStore],
  );
  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}

export function useSync(): SyncState {
  const ctx = useContext(SyncContext);
  if (!ctx) throw new Error("useSync debe usarse dentro de <SyncProvider>");
  return ctx;
}
