"use client";

import { useState } from "react";
import type { ExportStrings } from "@/i18n/dictionaries";
import { dateStamp, downloadCsv } from "@/lib/csv";
import { bankilyCsv, customersCsv, loadExportData, productsCsv } from "@/lib/export";
import { getDb } from "@/lib/offline/db";
import { useSync } from "./sync-context";

const KINDS = [
  { key: "customers", file: "clientes" },
  { key: "payments", file: "bankily" },
  { key: "products", file: "productos" },
] as const;

/**
 * Respaldo en CSV (Ajustes / Tienda). Lee solo IndexedDB, que es de la tienda activa por construcción (dueño único
 * de los datos locales + borrado al cerrar sesión), así que funciona offline y nunca mezcla cuentas. No toca la cola
 * ni la sincronización. Si los datos locales son de otra tienda (store_conflict) no exporta nada.
 */
export function ExportSection({ t }: { t: ExportStrings }) {
  const { pending, storeIssue } = useSync();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const blocked = storeIssue === "store_conflict";

  async function run(kind: (typeof KINDS)[number]) {
    if (busy || blocked) return;
    setBusy(true);
    try {
      const data = await loadExportData(getDb());
      const csv =
        kind.key === "customers"
          ? customersCsv(data, t.headers.customers)
          : kind.key === "payments"
            ? bankilyCsv(data, t.headers.payments)
            : productsCsv(data, t.headers.products);
      const file = `hisabna-${kind.file}-${dateStamp(Date.now())}.csv`;
      downloadCsv(file, csv);
      setMsg({ ok: true, text: t.done.replace("{file}", file) });
    } catch (e) {
      setMsg({ ok: false, text: t.failed.replace("{error}", e instanceof Error ? e.message : String(e)) });
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-4 rounded-card border border-line bg-bone p-3">
      <h2 className="text-sm font-semibold">{t.title}</h2>
      <p className="mt-1 text-xs text-ink-muted">{t.hint}</p>
      <div className="mt-2 grid gap-1.5">
        {KINDS.map((k) => (
          <button
            key={k.key}
            type="button"
            disabled={busy || blocked}
            onClick={() => void run(k)}
            className="min-h-11 rounded-card border border-line bg-paper px-3 text-start text-sm font-medium active:bg-bone-strong disabled:opacity-50"
          >
            {t[k.key]}
          </button>
        ))}
      </div>
      {blocked && <p role="alert" className="mt-2 text-xs text-ink-muted">{t.blocked}</p>}
      {pending > 0 && <p role="status" className="mt-2 text-xs tabular-nums text-ink-muted">{t.pendingNote.replace("{count}", String(pending))}</p>}
      {msg && (
        <p role={msg.ok ? "status" : "alert"} dir="auto" className="mt-2 break-words text-xs text-ink-muted">
          {msg.text}
        </p>
      )}
    </div>
  );
}
