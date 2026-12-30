"use client";

import { useEffect, useState } from "react";
import type { Dictionary } from "@/i18n/dictionaries";
import { getDb } from "@/lib/offline/db";
import { countPendingTotal, usePendingTotal } from "@/lib/offline/pendingCount";
import { flushAuditRemote } from "@/lib/supabase/auditSync";
import { useSync } from "./sync-context";

/**
 * Indicador compacto de red y sincronización para la cabecera. Tres estados: Sincronizado · Pendientes (con
 * contador) · Sin conexión. Con pendientes y red, tocarlo sincroniza al instante y muestra un resultado breve.
 * `hidden`: los datos locales no son de la tienda/sesión actual (sesión cerrada o conflicto de tienda), así que no
 * se muestra ningún contador residual.
 */
export function SyncIndicator({ dict, hidden }: { dict: Dictionary; hidden: boolean }) {
  const { online, canSync, syncing, flush, auth, expectSync } = useSync();
  const pending = usePendingTotal();
  const [fb, setFb] = useState<"done" | "failed" | null>(null);
  const [busy, setBusy] = useState(false);
  const t = dict.status.indicator;

  useEffect(() => {
    if (!fb) return;
    const id = setTimeout(() => setFb(null), 2500);
    return () => clearTimeout(id);
  }, [fb]);

  if (hidden) return null;

  const tappable = online && canSync && pending > 0 && !busy;
  async function sync() {
    if (!tappable) return;
    setBusy(true);
    setFb(null);
    try {
      await flush();
      await flushAuditRemote().catch(() => {});
      setFb((await countPendingTotal(getDb())) > 0 ? "failed" : "done");
    } catch {
      setFb("failed");
    } finally {
      setBusy(false);
    }
  }

  let label: string;
  let dot: string;
  let hint: string | undefined;
  if (busy || (online && syncing && pending > 0)) {
    label = t.syncing;
    dot = "bg-amber animate-pulse";
  } else if (fb) {
    label = fb === "done" ? t.done : t.failed;
    dot = fb === "done" ? "bg-payment" : "bg-amber";
  } else if (!online) {
    label = t.offline;
    dot = "bg-ink-muted";
    hint = t.offlineHint;
  } else if (pending > 0) {
    label = t.pending;
    dot = "bg-amber";
    hint = canSync ? t.tapHint.replace("{count}", String(pending)) : undefined;
  } else if (canSync || (auth === "unknown" && expectSync)) {
    label = t.synced;
    dot = "bg-payment";
  } else {
    return null; // modo local sin cuenta y sin pendientes: no hay nada que sincronizar
  }

  const showCount = pending > 0 && !fb;
  const body = (
    <>
      <span aria-hidden className={`size-2 shrink-0 rounded-full ${dot}`} />
      <span className="max-w-[5.5rem] truncate">{label}</span>
      {showCount && (
        <span dir="ltr" className="shrink-0 rounded-full bg-bone-strong px-1.5 font-semibold tabular-nums leading-5">
          {pending}
        </span>
      )}
    </>
  );
  const cls =
    "hairline inline-flex min-h-9 shrink-0 items-center gap-1.5 rounded-full bg-paper px-2.5 text-[11px] font-medium text-ink";

  return (
    <span role="status" aria-live="polite" title={hint}>
      {tappable ? (
        <button type="button" onClick={() => void sync()} aria-label={hint ?? label} className={`${cls} active:bg-bone-strong`}>
          {body}
        </button>
      ) : (
        <span className={cls} aria-label={hint ?? label}>
          {body}
        </span>
      )}
    </span>
  );
}
