"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { getDb } from "@/lib/offline/db";
import { flushAuditRemote } from "@/lib/supabase/auditSync";
import { getSupabase } from "@/lib/supabase/client";
import { countUnsent, signOutAndWipe } from "@/lib/supabase/signOut";
import { useSync } from "./sync-context";

/**
 * Cerrar sesión desde la cabecera (solo con sesión activa). Orden: 1) con red intenta subir lo pendiente,
 * 2) si aún quedan cambios sin subir pide confirmar que se DESCARTAN, 3) cierra sesión y borra los datos
 * locales de la cuenta (IndexedDB + tienda en caché), 4) navega a login y refresca la caché del router.
 */
export function SignOutButton({ dict, locale }: { dict: Dictionary; locale: Locale }) {
  const { auth, flush } = useSync();
  const router = useRouter();
  const [unsent, setUnsent] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const t = dict.auth;

  if (auth !== "signed_in") return null;
  const confirming = unsent !== null;

  const finish = async () => {
    const sb = getSupabase();
    if (!sb) throw new Error("not_configured");
    await signOutAndWipe(sb, getDb(), localStorage);
    setUnsent(null);
    router.replace(`/${locale}/login`);
    router.refresh(); // descarta la caché de rutas: no queda renderizada la vista protegida anterior
  };

  const run = async (check: boolean) => {
    setBusy(true);
    setFailed(false);
    try {
      if (check) {
        if (navigator.onLine) {
          await flush();
          await flushAuditRemote().catch(() => {});
        }
        const n = await countUnsent(getDb());
        if (n > 0) {
          setUnsent(n);
          return;
        }
      }
      await finish();
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        type="button"
        onClick={() => void run(true)}
        disabled={busy}
        aria-label={t.signOut}
        className="inline-flex size-11 shrink-0 items-center justify-center gap-1.5 rounded-full text-xs font-medium text-ink-muted hover:bg-bone-strong disabled:opacity-50 sm:w-auto sm:px-3"
      >
        <svg viewBox="0 0 24 24" className="size-5 rtl:-scale-x-100" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
          <path d="M9 4H5v16h4M16 8l4 4-4 4M20 12H9" />
        </svg>
        <span className="hidden sm:inline">{t.signOut}</span>
      </button>

      {confirming || failed ? (
        <div
          role="alertdialog"
          aria-modal="false"
          aria-labelledby="signout-title"
          className="absolute inset-x-0 top-full z-20 border-b border-line bg-bone px-4 py-3 text-start text-sm shadow-sm"
        >
          {confirming ? (
            <>
              <p id="signout-title" className="font-semibold">
                {t.signOutTitle}
              </p>
              <p className="mt-1 text-ink-muted">{t.signOutPending.replace("{count}", String(unsent))}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => void run(false)}
                  disabled={busy}
                  autoFocus
                  className="min-h-11 rounded-md border border-line bg-ink px-4 text-sm font-medium text-paper disabled:opacity-50"
                >
                  {t.signOutDiscard}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setUnsent(null);
                    setFailed(false);
                  }}
                  disabled={busy}
                  className="min-h-11 rounded-md border border-line px-4 text-sm font-medium disabled:opacity-50"
                >
                  {t.signOutCancel}
                </button>
              </div>
            </>
          ) : (
            <p id="signout-title" className="text-ink-muted">
              {t.signOutFailed}
            </p>
          )}
        </div>
      ) : null}
    </>
  );
}
