"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { MoneyText } from "@/components/MoneyText";
import { localeMeta, type Locale } from "@/i18n/config";
import type { AuditStrings } from "@/i18n/dictionaries";
import { useSync } from "@/components/sync-context";
import { countPendingAudit, listAudit } from "@/lib/offline/audit";
import { pullAuditRemote } from "@/lib/supabase/auditSync";
import { AUDIT_ENTITY_TYPES, getDb, watch, type AuditEntityType, type LocalAuditEntry } from "@/lib/offline/db";

type Filter = AuditEntityType | "all";

/** Claves del resumen que son importes (MRU) o códigos: siempre LTR, también en árabe. */
const MONEY_KEYS = new Set(["price", "amount"]);
const LTR_KEYS = new Set(["payment_ref", "phone", "stock"]);

function SummaryValue({ k, v, locale, t }: { k: string; v: string | number | boolean | null; locale: Locale; t: AuditStrings }) {
  if (v === null || v === "") return <span className="text-ink-muted">—</span>;
  if (typeof v === "number" && MONEY_KEYS.has(k)) return <MoneyText amount={v} locale={locale} className="text-sm" />;
  if (typeof v === "boolean") return <span>{v ? t.yes : t.no}</span>;
  if (k === "method" || k === "outcome") return <span>{t.values[String(v)] ?? String(v)}</span>;
  if (typeof v === "number" || LTR_KEYS.has(k)) {
    return (
      <span dir="ltr" className="font-mono tabular-nums [unicode-bidi:isolate]">
        {String(v)}
      </span>
    );
  }
  return <bdi>{String(v)}</bdi>;
}

/** Historial de eliminados/archivados (solo lectura), el más reciente primero y filtrable por tipo. */
export function AuditView({ locale, t }: { locale: Locale; t: AuditStrings }) {
  const [filter, setFilter] = useState<Filter>("all");
  const [rows, setRows] = useState<LocalAuditEntry[] | null>(null);

  const [pending, setPending] = useState(0);
  const { canSync, auth } = useSync();

  useEffect(() => watch(() => listAudit(getDb(), filter), setRows), [filter]);
  useEffect(() => watch(() => countPendingAudit(getDb()), setPending), []);
  // Trae lo que ya está en Supabase (RLS: tienda activa) y lo fusiona en local; la lista se refresca sola (watch).
  // Con tienda vinculada también cuando cambia el estado de sync; sin ella no hace nada y no hay errores.
  useEffect(() => {
    if (canSync) void pullAuditRemote();
  }, [canSync]);
  // "Solo local": hay que esperar a conocer el estado de sesión para no parpadear el aviso.
  const localOnly = !canSync && auth !== "unknown";

  const fmt = useMemo(
    () => new Intl.DateTimeFormat(localeMeta[locale].numberLocale, { dateStyle: "short", timeStyle: "short" }),
    [locale],
  );
  const filters: readonly Filter[] = ["all", ...AUDIT_ENTITY_TYPES];

  return (
    <section>
      <Link href={`/${locale}/catalog`} className="inline-flex min-h-11 items-center text-sm text-ink-muted underline underline-offset-2">
        {t.back}
      </Link>
      <h1 className="text-xl font-semibold">{t.title}</h1>
      <p className="mt-1 text-sm text-ink-muted">{t.hint}</p>

      <div role="radiogroup" aria-label={t.filterLabel} className="mt-3 flex flex-wrap gap-1.5">
        {filters.map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={filter === f}
            onClick={() => setFilter(f)}
            className={`min-h-11 rounded-full border px-3 text-sm font-medium ${
              filter === f ? "border-ink bg-ink text-paper" : "border-line bg-bone text-ink-muted active:bg-bone-strong"
            }`}
          >
            {t.filters[f]}
          </button>
        ))}
      </div>

      {pending > 0 && (
        <p role="status" className="mt-2 text-xs tabular-nums text-ink-muted">
          {t.pending.replace("{count}", String(pending))}
        </p>
      )}
      {localOnly && (
        <p role="note" className="mt-3 rounded-card border border-s-4 border-line border-s-amber bg-debt-soft/40 px-3 py-2.5 text-sm">
          {t.localOnly}
        </p>
      )}

      {rows !== null && (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-card border border-line bg-bone">
          {rows.map((e) => (
            <li key={e.id} className="px-3 py-3">
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-semibold">
                  {t.entities[e.entityType]} · {t.actions[e.action]}
                </p>
                <span dir="ltr" className="shrink-0 text-xs tabular-nums text-ink-muted [unicode-bidi:isolate]">
                  {fmt.format(e.createdAt)}
                </span>
              </div>
              <dl className="mt-1.5 space-y-0.5 text-sm">
                {Object.entries(e.summary).map(([k, v]) => (
                  <div key={k} className="flex items-baseline justify-between gap-3">
                    <dt className="shrink-0 text-ink-muted">{t.fields[k] ?? k}</dt>
                    <dd className="min-w-0 truncate text-end">
                      <SummaryValue k={k} v={v} locale={locale} t={t} />
                    </dd>
                  </div>
                ))}
              </dl>
              <p className="mt-1.5 text-xs text-ink-muted">
                {e.actorUserId ? (
                  <>
                    {t.actor}{" "}
                    <span dir="ltr" className="font-mono [unicode-bidi:isolate]" title={e.actorUserId}>
                      {e.actorUserId.slice(0, 8)}
                    </span>
                  </>
                ) : (
                  t.noSession
                )}{" "}
                · {e.syncStatus === "synced" ? t.synced : t.pendingSync}
              </p>
            </li>
          ))}
          {rows.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-muted">{t.empty}</li>}
        </ul>
      )}
    </section>
  );
}
