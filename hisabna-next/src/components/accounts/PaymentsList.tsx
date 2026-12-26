"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSync } from "@/components/sync-context";
import type { Locale } from "@/i18n/config";
import type { AccountsStrings } from "@/i18n/dictionaries";
import { entryStatus, getDb, watch, type LocalLedgerEntry, type RejectReason } from "@/lib/offline/db";
import { RecordLedgerError, setPaymentStatus, updatePaymentRef } from "@/lib/offline/ledger";
import { applyStatusFilter, makePaymentMatcher, STATUS_FILTERS, statusCounts, type StatusFilter } from "@/lib/paymentFilter";
import { SYNC_OWNER_KEY } from "@/lib/supabase/activeStore";
import { flushAuditRemote } from "@/lib/supabase/auditSync";
import { currentUserId } from "@/lib/supabase/session";
import { PaymentCard } from "./PaymentCard";
import { RejectPaymentSheet } from "./RejectPaymentSheet";
import { VerifyPaymentSheet } from "./VerifyPaymentSheet";

type Customer = { name: string; phone: string };
type Data = {
  entries: LocalLedgerEntry[];
  customers: Record<string, Customer>;
  /** Ids de pagos con registro de auditoría local. */
  audited: Set<string>;
  /** Cambios de pagos (alta o estado) aún en la cola de sincronización. */
  queued: number;
};

/** Pagos digitales: cabecera con pendientes, filtros por estado, buscador y tarjetas para el mostrador. */
export function PaymentsList({ locale, t }: { locale: Locale; t: AccountsStrings }) {
  const p = t.payments;
  const [data, setData] = useState<Data | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<StatusFilter>("pending_verification");
  const [query, setQuery] = useState("");
  // Modales: nada cambia hasta pulsar el botón de confirmación del modal.
  const [verifying, setVerifying] = useState<LocalLedgerEntry | null>(null);
  const [rejecting, setRejecting] = useState<LocalLedgerEntry | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const { auth, canSync } = useSync();
  // Tienda dueña de los datos locales: si cambia (o se cierra sesión) se limpian filtros y modales.
  const [ownerStore, setOwnerStore] = useState<string | null>(null);
  useEffect(() => watch(() => getDb().settings.get(SYNC_OWNER_KEY), (row) => setOwnerStore(row?.value ?? null)), []);
  useEffect(() => {
    setFilter("pending_verification");
    setQuery("");
    setErrors({});
    setVerifying(null);
    setRejecting(null);
  }, [auth, ownerStore]);

  // Las horas relativas ("hace 5 min") se refrescan cada minuto.
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  useEffect(
    () =>
      watch(async (): Promise<Data> => {
        const db = getDb();
        const [entries, customers, audit, queued] = await Promise.all([
          db.ledger_entries.filter((e) => e.kind === "payment" && e.method !== "cash").toArray(),
          db.customers.toArray(),
          db.audit_log.where("entityType").equals("payment").toArray(),
          db.sync_queue
            .where("[entity+status]")
            .anyOf([["ledger", "pending"], ["ledger", "syncing"], ["ledger_status", "pending"], ["ledger_status", "syncing"]])
            .count(),
        ]);
        return {
          entries,
          customers: Object.fromEntries(customers.map((c) => [c.id, { name: c.name, phone: c.phone }])),
          audited: new Set(audit.map((a) => a.entityId)),
          queued,
        };
      }, setData),
    [],
  );

  const counts = useMemo(() => statusCounts(data?.entries ?? []), [data]);

  const rows = useMemo(() => {
    if (!data) return [];
    const match = makePaymentMatcher(query);
    return applyStatusFilter(data.entries, filter)
      .filter((e) => match(e, data.customers[e.customerId]))
      .sort((a, b) => b.createdAt - a.createdAt);
  }, [data, filter, query]);

  async function run(id: string, action: () => Promise<unknown>): Promise<boolean> {
    if (busyId) return false;
    setBusyId(id);
    setErrors((e) => ({ ...e, [id]: "" }));
    try {
      await action();
      return true;
    } catch (e) {
      setErrors((prev) => ({ ...prev, [id]: e instanceof RecordLedgerError ? t.errors[e.code] : t.errors.generic }));
      return false;
    } finally {
      setBusyId(null);
    }
  }

  async function verify(entry: LocalLedgerEntry) {
    if (await run(entry.id, async () => setPaymentStatus(entry.id, "verified", { userId: await currentUserId() }))) setVerifying(null);
  }

  async function reject(entry: LocalLedgerEntry, reason: RejectReason) {
    if (await run(entry.id, async () => setPaymentStatus(entry.id, "rejected", { userId: await currentUserId(), reason }))) {
      setRejecting(null);
      void flushAuditRemote(); // sin await: no retrasa la UI ni puede fallar
    }
  }

  const syncMsg = (e: LocalLedgerEntry): string | null =>
    e.syncError ? (e.syncError === "duplicate_payment_ref" ? p.syncErrors.duplicate_payment_ref : p.syncErrors.other) : null;

  const pendingCount = counts.pending_verification;
  const noStore = !canSync && auth !== "unknown";
  const queued = data?.queued ?? 0;
  const notice = "mt-2 rounded-card border border-line bg-bone px-3 py-2 text-xs text-ink-muted";
  const searchDir = /[\u0600-\u06FF]/.test(query) ? "rtl" : query === "" ? undefined : "ltr";

  return (
    <div className="mt-3">
      {/* Barra superior compacta: contador de pendientes bien visible */}
      <div className="flex items-center justify-between gap-3">
        <p
          role="status"
          className={`inline-flex min-h-9 items-center gap-2 rounded-full px-3 text-sm font-bold tabular-nums ${
            pendingCount > 0 ? "bg-amber text-on-amber" : "bg-primary-soft text-status-verified"
          }`}
        >
          {pendingCount > 0 ? p.pendingCount.replace("{count}", String(pendingCount)) : p.pendingNone}
        </p>
        <Link href={`/${locale}/audit`} className="inline-flex min-h-11 items-center text-xs text-ink-muted underline underline-offset-2">
          {p.auditTrail}
        </Link>
      </div>

      {/* Filtros segmentados: etiqueta arriba y número abajo, para que no desborden en fr/ar */}
      <div role="radiogroup" aria-label={p.title} className="mt-2 grid grid-cols-4 gap-1 rounded-card border border-line bg-bone p-1">
        {STATUS_FILTERS.map((f) => {
          const active = filter === f;
          return (
            <button
              key={f}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => setFilter(f)}
              className={`flex min-h-14 min-w-0 flex-col items-center justify-center rounded-md px-1 leading-tight ${
                active ? "bg-primary text-primary-ink" : "text-ink-muted active:bg-bone-strong"
              }`}
            >
              <span className="w-full truncate text-center text-[12px] font-medium">{p.filters[f]}</span>
              <span className="text-base font-bold tabular-nums">{counts[f]}</span>
            </button>
          );
        })}
      </div>

      {/* Buscador: referencia / cliente / teléfono. LTR en cuanto se escribe una referencia o un número. */}
      <div className="relative mt-2">
        <svg viewBox="0 0 24 24" className="pointer-events-none absolute start-3 top-1/2 size-5 -translate-y-1/2 text-ink-muted" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" aria-hidden>
          <path d="M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14Zm9 16-4-4" />
        </svg>
        <input
          type="search"
          dir={searchDir}
          value={query}
          onChange={(ev) => setQuery(ev.target.value)}
          placeholder={p.searchPlaceholder}
          aria-label={p.searchLabel}
          autoComplete="off"
          className="h-11 w-full rounded-card border border-line bg-bone ps-10 pe-3 text-base outline-none"
        />
      </div>

      {noStore && (
        <p role="note" className={notice}>
          {p.localOnly}
        </p>
      )}
      {queued > 0 && (
        <p role="status" className={`${notice} tabular-nums`}>
          {p.queuePending.replace("{count}", String(queued))}
        </p>
      )}

      {data !== null && (
        <ul className="mt-3 space-y-2">
          {rows.map((e) => (
            <PaymentCard
              key={e.id}
              locale={locale}
              t={t}
              entry={e}
              customerName={data.customers[e.customerId]?.name ?? "—"}
              now={now}
              busy={busyId === e.id}
              message={errors[e.id] || syncMsg(e)}
              syncMessage={!errors[e.id] && syncMsg(e) !== null}
              hasAudit={data.audited.has(e.id)}
              onVerify={() => {
                setErrors((prev) => ({ ...prev, [e.id]: "" }));
                setVerifying(e);
              }}
              onReject={() => {
                setErrors((prev) => ({ ...prev, [e.id]: "" }));
                setRejecting(e);
              }}
              onSaveRef={(value) => run(e.id, () => updatePaymentRef(e.id, value))}
            />
          ))}
          {rows.length === 0 && (
            <li className="rounded-card border border-line bg-bone px-3 py-6 text-center text-sm text-ink-muted">
              {data.entries.length === 0 ? p.empty : p.noResults}
            </li>
          )}
        </ul>
      )}

      {verifying && entryStatus(verifying) === "pending_verification" && (
        <VerifyPaymentSheet
          locale={locale}
          t={p}
          customerName={data?.customers[verifying.customerId]?.name ?? "—"}
          amount={verifying.amount}
          paymentRef={verifying.referenceCode ?? null}
          busy={busyId === verifying.id}
          error={errors[verifying.id] || null}
          onConfirm={() => void verify(verifying)}
          onCancel={() => setVerifying(null)}
        />
      )}
      {rejecting && (
        <RejectPaymentSheet
          locale={locale}
          t={p}
          customerName={data?.customers[rejecting.customerId]?.name ?? "—"}
          amount={rejecting.amount}
          paymentRef={rejecting.referenceCode ?? null}
          busy={busyId === rejecting.id}
          error={errors[rejecting.id] || null}
          onConfirm={(reason) => void reject(rejecting, reason)}
          onCancel={() => setRejecting(null)}
        />
      )}
    </div>
  );
}
