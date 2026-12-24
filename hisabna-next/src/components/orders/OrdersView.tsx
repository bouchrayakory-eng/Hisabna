"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MoneyText } from "@/components/MoneyText";
import type { Locale } from "@/i18n/config";
import type { AccountsStrings, OrdersStrings } from "@/i18n/dictionaries";
import { getDb, watch, type LocalCustomer, type LocalOrder } from "@/lib/offline/db";
import { orderStatus, type OrderStatus } from "@/lib/offline/orders";
import { ImportSheet } from "./ImportSheet";
import { OrderSheet } from "./OrderSheet";

type Filter = "all" | OrderStatus;
const FILTERS: Filter[] = ["all", "pending", "partial", "paid"];

const badge: Record<OrderStatus, string> = {
  pending: "bg-debt-soft text-debt",
  partial: "bg-amber/20 text-ink",
  paid: "bg-payment-soft text-payment",
};

export function OrdersView({ locale, t, methods }: { locale: Locale; t: OrdersStrings; methods: AccountsStrings["methods"] }) {
  const [orders, setOrders] = useState<LocalOrder[] | null>(null);
  const [customers, setCustomers] = useState<LocalCustomer[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);

  useEffect(() => watch(() => getDb().orders.toArray(), setOrders), []);
  useEffect(() => watch(() => getDb().customers.toArray(), setCustomers), []);

  const sorted = useMemo(() => [...(orders ?? [])].sort((a, b) => b.createdAt - a.createdAt), [orders]);
  const counts = useMemo(() => {
    const c = { all: sorted.length, pending: 0, partial: 0, paid: 0 };
    for (const o of sorted) c[orderStatus(o)]++;
    return c;
  }, [sorted]);
  const visible = useMemo(() => (filter === "all" ? sorted : sorted.filter((o) => orderStatus(o) === filter)), [sorted, filter]);
  const customerName = useCallback(
    (o: LocalOrder) => customers.find((c) => c.id === o.customerId)?.name ?? o.buyerName,
    [customers],
  );
  // El sheet lee el pedido en vivo: tras cerrarlo muestra el resumen sin reabrir.
  const open = openId === null ? null : (sorted.find((o) => o.id === openId) ?? null);

  const closeImport = useCallback(() => setImporting(false), []);
  const closeOrderSheet = useCallback(() => setOpenId(null), []);
  const onImported = useCallback((o: LocalOrder) => {
    setImporting(false);
    setFilter("all");
    setOpenId(o.id);
  }, []);

  return (
    <section>
      <div className="flex items-center justify-between gap-2">
        <h1 className="text-xl font-semibold">{t.title}</h1>
        <button
          type="button"
          onClick={() => setImporting(true)}
          className="min-h-11 rounded-card border border-line bg-bone px-3 text-sm font-semibold active:bg-bone-strong"
        >
          {t.importButton}
        </button>
      </div>

      <div role="radiogroup" aria-label={t.title} className="mt-3 grid grid-cols-4 gap-1 rounded-card border border-line bg-bone p-1">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={filter === f}
            onClick={() => setFilter(f)}
            className={`min-h-11 truncate rounded-lg px-1 text-[13px] font-semibold ${
              filter === f ? "bg-ink text-paper" : "text-ink-muted active:bg-bone-strong"
            }`}
          >
            {t.filters[f]}{" "}
            <span dir="ltr" className="tabular-nums opacity-70">
              {counts[f]}
            </span>
          </button>
        ))}
      </div>

      {orders !== null && (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-card border border-line bg-bone">
          {visible.map((o) => {
            const st = orderStatus(o);
            return (
              <li key={o.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(o.id)}
                  className="flex min-h-14 w-full items-center justify-between gap-3 px-3 py-2 text-start active:bg-bone-strong"
                >
                  <span className="min-w-0">
                    <span className="block truncate text-[15px] font-medium leading-tight">{customerName(o)}</span>
                    <span className="block truncate text-xs leading-tight text-ink-muted">
                      {o.lines.map((l, i) => (
                        <span key={i}>
                          {i > 0 && ", "}
                          <bdi>{l.name}</bdi>{" "}
                          <span dir="ltr" className="inline-block [unicode-bidi:isolate]">
                            ×{l.qty}
                          </span>
                        </span>
                      ))}
                    </span>
                  </span>
                  <span className="flex shrink-0 flex-col items-end gap-0.5">
                    <MoneyText amount={o.total} locale={locale} className="text-[15px]" />
                    <span className={`rounded-full px-2 text-[11px] font-semibold leading-5 ${badge[st]}`}>
                      {o.settlement === "credit" ? t.credit : t.filters[st]}
                    </span>
                  </span>
                </button>
              </li>
            );
          })}
          {visible.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-ink-muted">{sorted.length === 0 ? t.empty : t.noResults}</li>
          )}
        </ul>
      )}

      {importing && <ImportSheet locale={locale} t={t} onClose={closeImport} onImported={onImported} />}
      {open && (
        <OrderSheet locale={locale} t={t} methods={methods} order={open} customerName={customerName(open)} onClose={closeOrderSheet} />
      )}
    </section>
  );
}
