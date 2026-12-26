"use client";

import { useState } from "react";
import { useConfirm } from "@/components/ui/ConfirmSheet";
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
  const { ask, dialog } = useConfirm();
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const t = dict.storeNotice;

  if (storeIssue !== "store_conflict" && storeIssue !== "no_store") return null;

  const btn = "min-h-11 rounded-card border border-line px-3 text-sm font-medium active:bg-bone-strong disabled:opacity-50";

  if (storeIssue === "no_store") {
    return (
      <section role="status" className="border-b border-s-4 border-b-line border-s-amber bg-debt-soft/40 px-4 py-3 text-sm">
        <p className="font-semibold">{t.noStoreTitle}</p>
        <p className="mt-1 text-ink-muted">{t.noStoreBody}</p>
        <p className="mt-1 text-xs text-ink-muted">{t.noStoreLocalNote}</p>
        <div className="mt-3 flex items-center gap-3">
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
            className="min-h-11 flex-1 rounded-card bg-primary px-4 text-sm font-semibold text-primary-ink active:opacity-90 disabled:opacity-50"
          >
            {creating ? t.creating : t.createStore}
          </button>
          <button
            type="button"
            onClick={retryStore}
            disabled={creating}
            className="min-h-11 shrink-0 px-1 text-sm underline underline-offset-2 disabled:opacity-50"
          >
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

  // Desvincular = borrar TODOS los datos locales: confirmación de alto impacto (hay que marcar la casilla).
  const discard = async () => {
    const ok = await ask({
      title: t.discardTitle,
      body: t.discardWarning.replace("{count}", String(pending)),
      confirmLabel: t.confirmDiscard,
      cancelLabel: t.cancel,
      tone: "danger",
      ackLabel: t.discardAck,
    });
    if (!ok) return;
    setBusy(true);
    setFailed(false);
    try {
      await discardLocal(); // al terminar el aviso desaparece (la tienda pasa a ser la dueña)
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <section role="alert" className="border-b border-s-4 border-b-line border-s-amber bg-debt-soft/40 px-4 py-3 text-sm">
      <p className="font-semibold">{t.conflictTitle}</p>
      <p className="mt-1 text-ink-muted">{t.conflictBody}</p>
      <div className="mt-3 flex flex-col gap-2">
        <button type="button" onClick={keepLocal} disabled={busy} className={btn}>
          {t.keepLocal}
        </button>
        <button type="button" onClick={() => void discard()} disabled={busy} className={btn}>
          {busy ? t.discarding : t.discard}
        </button>
      </div>
      {dialog}
      {failed ? <p className="mt-2 text-ink-muted">{t.discardFailed}</p> : null}
    </section>
  );
}
