"use client";

import { useState } from "react";
import type { Dictionary } from "@/i18n/dictionaries";
import { useSync } from "./sync-context";

/**
 * Avisos de tienda (sesión válida pero sin sincronizar):
 * - store_conflict: datos locales de otra tienda -> decisión explícita (borrar exige confirmación).
 * - no_store: la cuenta no tiene fila en stores -> estado informativo.
 */
export function StoreNotice({ dict }: { dict: Dictionary }) {
  const { storeIssue, pending, keepLocal, discardLocal, retryStore, createStore } = useSync();
  const [creating, setCreating] = useState(false);
  const [createFailed, setCreateFailed] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const t = dict.storeNotice;

  if (storeIssue !== "store_conflict" && storeIssue !== "no_store") return null;

  const btn = "rounded-md border border-line px-3 py-2 text-sm font-medium disabled:opacity-50";

  if (storeIssue === "no_store") {
    return (
      <section role="status" className="border-b border-line bg-bone px-4 py-3 text-sm">
        <p className="font-semibold">{t.noStoreTitle}</p>
        <p className="mt-1 text-ink-muted">{t.noStoreBody}</p>
        <p className="mt-1 font-medium">{t.noStoreLocalNote}</p>
        <div className="mt-2 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={creating}
            onClick={async () => {
              setCreating(true);
              setCreateFailed(false);
              try {
                await createStore(); // al resolverse la tienda este aviso desaparece
              } catch {
                setCreateFailed(true);
              } finally {
                setCreating(false);
              }
            }}
            className={`${btn} bg-ink text-paper`}
          >
            {creating ? t.creating : t.createStore}
          </button>
          <button type="button" onClick={retryStore} disabled={creating} className={btn}>
            {t.retry}
          </button>
        </div>
        {createFailed ? (
          <p role="alert" className="mt-2 text-debt">
            {t.createFailed}
          </p>
        ) : null}
      </section>
    );
  }

  const confirm = async () => {
    setBusy(true);
    setFailed(false);
    try {
      await discardLocal(); // al terminar el aviso desaparece (la tienda pasa a ser la dueña)
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  };

  return (
    <section role="alert" className="border-b border-line bg-bone px-4 py-3 text-sm">
      <p className="font-semibold">{t.conflictTitle}</p>
      <p className="mt-1 text-ink-muted">{t.conflictBody}</p>
      {confirming ? (
        <div className="mt-3 rounded-md border border-line p-3">
          <p className="font-semibold">{t.discardTitle}</p>
          <p className="mt-1 text-ink-muted">{t.discardWarning.replace("{count}", String(pending))}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <button type="button" onClick={confirm} disabled={busy} className={btn}>
              {busy ? t.discarding : t.confirmDiscard}
            </button>
            <button type="button" onClick={() => setConfirming(false)} disabled={busy} className={btn}>
              {t.cancel}
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-3 flex flex-col gap-2">
          <button type="button" onClick={keepLocal} className={btn}>
            {t.keepLocal}
          </button>
          <button type="button" onClick={() => setConfirming(true)} className={btn}>
            {t.discard}
          </button>
        </div>
      )}
      {failed ? <p className="mt-2 text-ink-muted">{t.discardFailed}</p> : null}
    </section>
  );
}
