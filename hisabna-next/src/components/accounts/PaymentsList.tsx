"use client";

import { useEffect, useMemo, useState } from "react";
import { MoneyText } from "@/components/MoneyText";
import { localeMeta, type Locale } from "@/i18n/config";
import type { AccountsStrings } from "@/i18n/dictionaries";
import { entryStatus, getDb, watch, type LocalLedgerEntry, type PaymentStatus } from "@/lib/offline/db";
import { RecordLedgerError, setPaymentStatus, updatePaymentRef } from "@/lib/offline/ledger";
import { applyPaymentFilter, isBankilyPending, type PaymentFilter } from "@/lib/paymentFilter";
import { SYNC_OWNER_KEY } from "@/lib/supabase/activeStore";
import { getSupabase } from "@/lib/supabase/client";
import { useSync } from "@/components/sync-context";

type Data = { entries: LocalLedgerEntry[]; names: Record<string, string> };

/** Usuario de la sesión actual, si la hay (offline getSession lee el almacenamiento local). */
async function currentUserId(): Promise<string | undefined> {
  const sb = getSupabase();
  if (!sb) return undefined;
  try {
    const { data } = await sb.auth.getSession();
    return data.session?.user.id;
  } catch {
    return undefined;
  }
}

const badgeClass: Record<PaymentStatus, string> = {
  pending_verification: "bg-debt-soft text-debt",
  verified: "bg-payment-soft text-payment",
  rejected: "bg-bone-strong text-ink-muted",
};

/** Pagos digitales (todo lo que no es efectivo): los pendientes arriba, para comprobarlos en la app del operador. */
export function PaymentsList({ locale, t }: { locale: Locale; t: AccountsStrings }) {
  const p = t.payments;
  const [data, setData] = useState<Data | null>(null);
  const [editing, setEditing] = useState<{ id: string; value: string } | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [filter, setFilter] = useState<PaymentFilter>("all");
  const { auth } = useSync();
  // Tienda dueña de los datos locales: si cambia (o se cierra sesión) el filtro vuelve a "todos".
  const [ownerStore, setOwnerStore] = useState<string | null>(null);
  useEffect(
    () => watch(() => getDb().settings.get(SYNC_OWNER_KEY), (row) => setOwnerStore(row?.value ?? null)),
    [],
  );
  useEffect(() => {
    setFilter("all");
    setEditing(null);
    setErrors({});
  }, [auth, ownerStore]);

  useEffect(
    () =>
      watch(async (): Promise<Data> => {
        const db = getDb();
        const [entries, customers] = await Promise.all([
          db.ledger_entries.filter((e) => e.kind === "payment" && e.method !== "cash").toArray(),
          db.customers.toArray(),
        ]);
        return { entries, names: Object.fromEntries(customers.map((c) => [c.id, c.name])) };
      }, setData),
    [],
  );

  const bankilyPendingCount = useMemo(() => (data?.entries ?? []).filter(isBankilyPending).length, [data]);

  const rows = useMemo(
    () =>
      [...applyPaymentFilter(data?.entries ?? [], filter)].sort((a, b) => {
        const pa = entryStatus(a) === "pending_verification" ? 0 : 1;
        const pb = entryStatus(b) === "pending_verification" ? 0 : 1;
        return pa - pb || b.createdAt - a.createdAt;
      }),
    [data, filter],
  );

  const fmt = useMemo(
    () => new Intl.DateTimeFormat(localeMeta[locale].numberLocale, { dateStyle: "short", timeStyle: "short" }),
    [locale],
  );

  async function run(id: string, action: () => Promise<unknown>) {
    if (busyId) return;
    setBusyId(id);
    setErrors((e) => ({ ...e, [id]: "" }));
    try {
      await action();
      setEditing(null);
    } catch (e) {
      setErrors((prev) => ({ ...prev, [id]: e instanceof RecordLedgerError ? t.errors[e.code] : t.errors.generic }));
    } finally {
      setBusyId(null);
    }
  }

  const act = (id: string, next: "verified" | "rejected") =>
    run(id, async () => setPaymentStatus(id, next, { userId: await currentUserId() }));

  return (
    <div className="mt-3">
      <p className="text-xs text-ink-muted">{p.listHint}</p>
      <div className="mt-2 flex">
        <button
          type="button"
          aria-pressed={filter === "bankily_pending"}
          onClick={() => setFilter((f) => (f === "bankily_pending" ? "all" : "bankily_pending"))}
          className={`flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-medium ${
            filter === "bankily_pending" ? "border-ink bg-ink text-paper" : "border-line bg-bone text-ink-muted active:bg-bone-strong"
          }`}
        >
          {p.filterBankilyPending}
          {bankilyPendingCount > 0 && (
            <span className="rounded-full bg-amber px-1.5 text-[11px] font-bold leading-5 tabular-nums text-white">{bankilyPendingCount}</span>
          )}
        </button>
      </div>
      {data !== null && (
        <ul className="mt-2 divide-y divide-line overflow-hidden rounded-card border border-line bg-bone">
          {rows.map((e) => {
            const status = entryStatus(e);
            const pending = status === "pending_verification";
            const isEditing = editing?.id === e.id;
            const busy = busyId === e.id;
            const syncMsg = e.syncError
              ? e.syncError === "duplicate_payment_ref"
                ? p.syncErrors.duplicate_payment_ref
                : p.syncErrors.other
              : null;
            return (
              <li key={e.id} className="px-3 py-2.5">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <bdi className="block truncate text-[15px] font-medium leading-tight">{data.names[e.customerId] ?? "—"}</bdi>
                    <span className="block text-xs leading-tight text-ink-muted">
                      {e.method ? t.methods[e.method] : ""} ·{" "}
                      <span dir="ltr" className="inline-block tabular-nums [unicode-bidi:isolate]">
                        {fmt.format(e.createdAt)}
                      </span>
                    </span>
                    {e.referenceCode && (
                      // payment_ref siempre LTR, también en árabe.
                      <span dir="ltr" className="mt-0.5 inline-block font-mono text-xs tabular-nums [unicode-bidi:isolate]">
                        {e.referenceCode}
                      </span>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-1">
                    <MoneyText amount={e.amount} locale={locale} tone={status === "verified" ? "payment" : "neutral"} className="text-[15px]" />
                    <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${badgeClass[status]}`}>{p.status[status]}</span>
                  </div>
                </div>

                {isEditing && (
                  <div className="mt-2 flex gap-2">
                    <input
                      dir="ltr"
                      value={editing.value}
                      onChange={(ev) => setEditing({ id: e.id, value: ev.target.value })}
                      aria-label={p.refLabel}
                      autoComplete="off"
                      maxLength={64}
                      className="h-11 min-w-0 flex-1 rounded-card border border-line bg-paper px-3 text-base uppercase outline-none"
                    />
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => run(e.id, () => updatePaymentRef(e.id, editing.value))}
                      className="min-h-11 rounded-card bg-ink px-3 text-sm font-semibold text-paper disabled:opacity-40"
                    >
                      {p.saveRef}
                    </button>
                    <button type="button" onClick={() => setEditing(null)} className="min-h-11 px-2 text-sm underline">
                      {p.cancel}
                    </button>
                  </div>
                )}

                {pending && !isEditing && (
                  <div className="mt-2 grid grid-cols-[1fr_1fr_auto] gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => act(e.id, "verified")}
                      className="min-h-11 rounded-card bg-payment text-sm font-semibold text-white disabled:opacity-40"
                    >
                      {p.confirm}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => act(e.id, "rejected")}
                      className="min-h-11 rounded-card border border-line bg-paper text-sm font-semibold text-debt disabled:opacity-40"
                    >
                      {p.reject}
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => setEditing({ id: e.id, value: e.referenceCode ?? "" })}
                      className="min-h-11 px-2 text-sm underline"
                    >
                      {p.editRef}
                    </button>
                  </div>
                )}

                {(syncMsg || errors[e.id]) && (
                  <p role="alert" className="mt-1.5 text-xs text-debt">
                    {errors[e.id] || syncMsg}
                    {!errors[e.id] && syncMsg && e.referenceCode && (
                      <>
                        {" "}
                        <bdi dir="ltr" className="font-mono font-semibold tabular-nums">
                          {e.referenceCode}
                        </bdi>
                      </>
                    )}
                  </p>
                )}
              </li>
            );
          })}
          {rows.length === 0 && <li className="px-3 py-6 text-center text-sm text-ink-muted">{p.empty}</li>}
        </ul>
      )}
    </div>
  );
}
