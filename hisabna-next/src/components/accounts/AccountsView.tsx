"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MoneyText } from "@/components/MoneyText";
import type { Locale } from "@/i18n/config";
import type { AccountsStrings } from "@/i18n/dictionaries";
import { getDb, watch, type LocalCustomer } from "@/lib/offline/db";
import { seedDemoCustomers } from "@/lib/offline/ledger";
import { useShopSettings } from "@/lib/offline/settings";
import type { ReceiptData } from "@/lib/receipt";
import { makeMatcher } from "@/lib/search";
import { Sheet } from "@/components/ui/Sheet";
import { MovementSheet } from "./MovementSheet";
import { PaymentsList } from "./PaymentsList";
import { QuickCustomerForm } from "./QuickCustomerForm";
import { ReceiptModal } from "./ReceiptModal";

export function AccountsView({ locale, t }: { locale: Locale; t: AccountsStrings }) {
  const { shopName } = useShopSettings();
  const [customers, setCustomers] = useState<LocalCustomer[] | null>(null);
  const [query, setQuery] = useState("");
  const [sheet, setSheet] = useState<{ customerId: string | null } | null>(null);
  const [receipt, setReceipt] = useState<ReceiptData | null>(null);
  const [newCustomerOpen, setNewCustomerOpen] = useState(false);
  const [tab, setTab] = useState<"customers" | "payments">("customers");
  const [pendingPayments, setPendingPayments] = useState(0);
  // Clientes cuyo alta aún no está en el servidor: "pendiente" (en cola/reintentando) o "error" (el servidor lo rechazó).
  const [customerSync, setCustomerSync] = useState<Record<string, { failed: boolean; error: string | null }>>({});
  useEffect(
    () =>
      watch(
        async () => {
          const items = await getDb()
            .sync_queue.where("[entity+status]")
            .anyOf([["customer", "pending"], ["customer", "syncing"], ["customer", "conflict"]])
            .toArray();
          return Object.fromEntries(items.map((i) => [i.entityId, { failed: i.status === "conflict", error: i.lastError }]));
        },
        setCustomerSync,
      ),
    [],
  );

  useEffect(() => {
    if (process.env.NODE_ENV !== "production") void seedDemoCustomers();
    return watch(() => getDb().customers.toArray(), setCustomers);
  }, []);
  useEffect(
    () =>
      watch(
        () => getDb().ledger_entries.filter((e) => e.kind === "payment" && e.status === "pending_verification").count(),
        setPendingPayments,
      ),
    [],
  );

  const sorted = useMemo(
    () => [...(customers ?? [])].sort((a, b) => b.balance - a.balance || a.name.localeCompare(b.name)),
    [customers],
  );
  const total = useMemo(() => sorted.reduce((s, c) => s + Math.max(c.balance, 0), 0), [sorted]);
  const visible = useMemo(() => sorted.filter(makeMatcher(query)), [sorted, query]);

  const closeSheet = useCallback(() => setSheet(null), []);
  const closeNewCustomer = useCallback(() => setNewCustomerOpen(false), []);
  const closeReceipt = useCallback(() => setReceipt(null), []);
  const onSaved = useCallback(
    (r: Omit<ReceiptData, "shopName">) => {
      setSheet(null);
      setReceipt({ ...r, shopName });
    },
    [shopName],
  );

  return (
    <section>
      <div className="sticky z-[5] -mx-4 -mt-4 border-b border-line bg-paper px-4 pb-3 pt-3" style={{ top: "var(--header-height)" }}>
        <h1 className="sr-only">{t.title}</h1>
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-xs text-ink-muted">{t.totalReceivable}</span>
          <MoneyText amount={total} locale={locale} tone={total > 0 ? "debt" : "neutral"} className="text-2xl font-semibold" />
        </div>
        <div role="tablist" aria-label={t.title} className="mt-2 grid grid-cols-2 gap-1 rounded-card border border-line bg-bone p-1">
          {(["customers", "payments"] as const).map((k) => {
            const active = tab === k;
            return (
              <button
                key={k}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setTab(k)}
                className={`flex min-h-10 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold ${
                  active ? "bg-ink text-paper" : "text-ink-muted active:bg-bone-strong"
                }`}
              >
                {k === "customers" ? t.payments.tabCustomers : t.payments.tabPayments}
                {k === "payments" && pendingPayments > 0 && (
                  <span className="rounded-full bg-amber px-1.5 text-[11px] font-bold leading-5 tabular-nums text-on-amber">{pendingPayments}</span>
                )}
              </button>
            );
          })}
        </div>
        <div className={`mt-2 flex gap-2 ${tab === "payments" ? "hidden" : ""}`}>
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t.searchPlaceholder}
            aria-label={t.searchPlaceholder}
            autoComplete="off"
            className="h-11 min-w-0 flex-1 rounded-card border border-line bg-bone px-3 text-base outline-none"
          />
          <button
            type="button"
            onClick={() => setNewCustomerOpen(true)}
            className="h-11 shrink-0 rounded-card border border-line bg-bone px-3 text-sm font-semibold active:bg-bone-strong"
          >
            {t.newCustomer.open}
          </button>
        </div>
      </div>

      {tab === "payments" && <PaymentsList locale={locale} t={t} />}

      {tab === "customers" && customers !== null && (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-card border border-line bg-bone">
          {visible.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => setSheet({ customerId: c.id })}
                className="flex min-h-14 w-full items-center justify-between gap-3 px-3 py-2 text-start active:bg-bone-strong"
              >
                <span className="min-w-0">
                  <bdi className="block truncate text-[15px] font-medium leading-tight">{c.name}</bdi>
                  {c.phone !== "" && (
                    <span className="block truncate text-xs leading-tight text-ink-muted">
                      <span dir="ltr" className="inline-block tabular-nums [unicode-bidi:isolate]">
                        +{c.phone}
                      </span>
                    </span>
                  )}
                  {customerSync[c.id] && (
                    <span className={`mt-0.5 block text-xs leading-tight ${customerSync[c.id]!.failed ? "text-debt" : "text-status-pending"}`}>
                      {customerSync[c.id]!.failed ? t.customerSync.failed : t.customerSync.pending}
                      {customerSync[c.id]!.error && (
                        <>
                          {": "}
                          <bdi dir="ltr" className="break-words font-mono">
                            {customerSync[c.id]!.error}
                          </bdi>
                        </>
                      )}
                    </span>
                  )}
                </span>
                <MoneyText
                  amount={c.balance}
                  locale={locale}
                  tone={c.balance > 0 ? "debt" : c.balance < 0 ? "payment" : "neutral"}
                  className="shrink-0 text-[15px]"
                />
              </button>
            </li>
          ))}
          {visible.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-ink-muted">{sorted.length === 0 ? t.empty : t.noResults}</li>
          )}
        </ul>
      )}

      {/* Botón fijo, por encima de la barra de navegación */}
      <div
        className="pointer-events-none fixed inset-x-0 z-20"
        style={{ bottom: "calc(var(--nav-height) + env(safe-area-inset-bottom) + 0.75rem)" }}
      >
        <div className="relative mx-auto flex max-w-xl justify-end px-4">
          <button
            type="button"
            onClick={() => setSheet({ customerId: null })}
            className="pointer-events-auto flex min-h-[52px] items-center gap-1.5 rounded-full bg-primary px-5 text-base font-semibold text-primary-ink shadow-lg active:opacity-90"
          >
            <span aria-hidden className="text-xl leading-none">
              +
            </span>
            {t.addMovement}
          </button>
        </div>
      </div>

      {sheet && (
        <MovementSheet
          locale={locale}
          t={t}
          customers={sorted}
          initialCustomerId={sheet.customerId}
          onClose={closeSheet}
          onSaved={onSaved}
        />
      )}

      {newCustomerOpen && (
        <Sheet title={t.newCustomer.title} closeLabel={t.close} onClose={closeNewCustomer}>
          <QuickCustomerForm
            t={t.newCustomer}
            customers={sorted}
            onCreated={closeNewCustomer} // la lista se actualiza sola (consulta viva)
            onUseExisting={(c) => {
              setNewCustomerOpen(false);
              setSheet({ customerId: c.id });
            }}
            onCancel={closeNewCustomer}
          />
        </Sheet>
      )}

      {receipt && <ReceiptModal locale={locale} t={t} data={receipt} onClose={closeReceipt} />}
    </section>
  );
}
