"use client";

import { useState } from "react";
import type { Dictionary } from "@/i18n/dictionaries";
import { getSupabase } from "@/lib/supabase/client";
import { useSync } from "./sync-context";

/**
 * Cerrar sesión desde la cabecera (solo con sesión activa). Con cambios locales sin subir
 * pide confirmación; los datos locales NO se borran (SyncGate limpia solo la tienda activa en caché).
 */
export function SignOutButton({ dict }: { dict: Dictionary }) {
  const { auth, pending } = useSync();
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const t = dict.auth;

  if (auth !== "signed_in") return null;

  const doSignOut = async () => {
    setBusy(true);
    setFailed(false);
    try {
      const { error } = (await getSupabase()?.auth.signOut()) ?? {};
      if (error) throw error;
      setConfirming(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const onClick = () => {
    if (pending > 0) setConfirming(true);
    else void doSignOut();
  };

  return (
    <>
      <button
        type="button"
        onClick={onClick}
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
              <p className="mt-1 text-ink-muted">{t.signOutPending.replace("{count}", String(pending))}</p>
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={doSignOut}
                  disabled={busy}
                  autoFocus
                  className="min-h-11 rounded-md border border-line bg-ink px-4 text-sm font-medium text-paper disabled:opacity-50"
                >
                  {t.signOut}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setConfirming(false);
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
