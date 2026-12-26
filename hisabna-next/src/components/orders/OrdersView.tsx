"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MoneyText } from "@/components/MoneyText";
import { useSync } from "@/components/sync-context";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import { localeMeta, type Locale } from "@/i18n/config";
import type { AccountsStrings, OrdersStrings } from "@/i18n/dictionaries";
import { getDb, watch, type LocalCustomer, type LocalOrder } from "@/lib/offline/db";
import { orderStatus, type OrderStatus } from "@/lib/offline/orders";
import { formatRelative } from "@/lib/relativeTime";
import { ImportSheet } from "./ImportSheet";
import { NewOrderSheet } from "./NewOrderSheet";
import { OrderSheet } from "./OrderSheet";

type Filter = "all" | OrderStatus;
const FILTERS: Filter[] = ["all", "pending", "partial", "paid"];

const badgeTone: Record<OrderStatus, BadgeTone> = { pending: "pending", partial: "partial", paid: "ok" };

const chip = "inline-flex items-center whitespace-nowrap rounded-full border border-line bg-paper px-2 text-[11px] font-semibold leading-5";

export function OrdersView({ locale, t, accounts }: { locale: Locale; t: OrdersStrings; accounts: AccountsStrings }) {
  const [orders, setOrders] = useState<LocalOrder[] | null>(null);
  const [customers, setCustomers] = useState<LocalCustomer[]>([]);
  const [filter, setFilter] = useState<Filter>("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [creating, setCreating] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const { pending } = useSync();
  const numberLocale = localeMeta[locale].numberLocale;

  useEffect(() => watch(() => getDb().orders.toArray(), setOrders), []);
  useEffect(() => watch(() => getDb().customers.toArray(), setCustomers), []);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const sorted = useMemo(() => [...(orders ?? [])].sort((a, b) => b.createdAt - a.createdAt), [orders]);
  const counts = useMemo(() => {
    const c = { all: sorted.length, pending: 0, partial: 0, paid: 0 };
    for (const o of sorted) c[orderStatus(o)]++;
    return c;
  }, [sorted]);
  const visible = useMemo(() => (filter === "all" ? sorted : sorted.filter((o) => orderStatus(o) === filter)), [sorted, filter]);
  const customerOf = useCallback((o: LocalOrder) => customers.find((c) => c.id === o.customerId), [customers]);
  const customerName = useCallback((o: LocalOrder) => customerOf(o)?.name ?? o.buyerName, [customerOf]);
  // El sheet lee el pedido en vivo: tras cerrarlo muestra el resumen sin reabrir.
  const open = openId === null ? null : (sorted.find((o) => o.id === openId) ?? null);

  const closeImport = useCallback(() => setImporting(false), []);
  const closeNew = useCallback(() => setCreating(false), []);
  const closeOrderSheet = useCallback(() => setOpenId(null), []);
  const onCreated = useCallback((o: LocalOrder) => {
    setImporting(false);
    setCreating(false);
    setFilter("all");
    setOpenId(o.id);
  }, []);

  return (
    <section>
      <h1 className="text-xl font-semibold">{t.title}</h1>

      {/* CTA principal ancho; la importación HSB1 es secundaria y no compite con él. */}
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={() => setCreating(true)}
          className="min-h-[52px] min-w-0 flex-1 rounded-card bg-primary px-4 text-base font-semibold text-primary-ink active:opacity-90"
        >
          {t.newOrder}
        </button>
        <button
          type="button"
          onClick={() => setImporting(true)}
          className="min-h-[52px] shrink-0 rounded-card border border-line bg-bone px-3 text-sm font-semibold active:bg-bone-strong"
        >
          {t.importButton}
        </button>
      </div>

      {pending > 0 && (
        <p role="status" className="mt-2 rounded-card border border-line bg-bone px-3 py-2 text-xs tabular-nums text-ink-muted">
          {t.queuePending.replace("{count}", String(pending))}
        </p>
      )}

      <div role="radiogroup" aria-label={t.title} className="mt-3 grid grid-cols-4 gap-1 rounded-card border border-line bg-bone p-1">
        {FILTERS.map((f) => (
          <button
            key={f}
            type="button"
            role="radio"
            aria-checked={filter === f}
            onClick={() => setFilter(f)}
            className={`flex min-h-14 min-w-0 flex-col items-center justify-center rounded-md px-1 leading-tight ${
              filter === f ? "bg-primary text-primary-ink" : "text-ink-muted active:bg-bone-strong"
            }`}
          >
            <span className="w-full truncate text-center text-[12px] font-medium">{t.filters[f]}</span>
            <span dir="ltr" className="text-base font-bold tabular-nums">
              {counts[f]}
            </span>
          </button>
        ))}
      </div>

      {orders !== null && (
        <ul className="mt-3 space-y-2">
          {visible.map((o) => {
            const st = orderStatus(o);
            const name = customerName(o);
            const phone = (customerOf(o)?.phone || o.buyerPhone).replace(/\D/g, "");
            return (
              <li key={o.id} className="overflow-hidden rounded-card border border-line bg-bone">
                <button type="button" onClick={() => setOpenId(o.id)} className="block w-full px-3 pt-3 text-start active:bg-bone-strong">
                  {/* 1 · quién y cuánto */}
                  <span className="flex items-start justify-between gap-3">
                    <bdi className="min-w-0 truncate text-base font-semibold leading-tight">{name}</bdi>
                    <MoneyText amount={o.total} locale={locale} className="shrink-0 text-lg font-bold" />
                  </span>
                  {/* 2 · estado, cuándo y origen */}
                  <span className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 pb-2 text-xs text-ink-muted">
                    <StatusBadge tone={badgeTone[st]}>{o.settlement === "credit" ? t.credit : t.filters[st]}</StatusBadge>
                    <time dateTime={new Date(o.createdAt).toISOString()} title={new Date(o.createdAt).toLocaleString(numberLocale)} className="tabular-nums">
                      {formatRelative(o.createdAt, now, numberLocale)}
                    </time>
                    {o.sourceId && (
                      <span dir="ltr" className={`${chip} font-mono tracking-wide`}>
                        HSB1
                      </span>
                    )}
                    {o.priceAdjusted && <span className={`${chip} border-amber/60 text-ink`}>{t.priceAdjusted}</span>}
                  </span>
                </button>
                {/* 3 · teléfono (LTR) y acceso rápido a WhatsApp: fuera del botón de la tarjeta */}
                {phone.length >= 8 && (
                  <div className="flex items-center justify-between gap-2 border-t border-line px-3">
                    <span dir="ltr" className="text-sm tabular-nums text-ink-muted [unicode-bidi:isolate]">
                      +{phone}
                    </span>
                    <a
                      href={`https://wa.me/${phone}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      aria-label={t.whatsappAria.replace("{name}", name)}
                      className="inline-flex min-h-11 items-center gap-1.5 px-1 text-sm font-medium text-primary-fg"
                    >
                      WhatsApp
                      <svg viewBox="0 0 24 24" className="size-4 rtl:-scale-x-100" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <path d="M7 17 17 7M9 7h8v8" />
                      </svg>
                    </a>
                  </div>
                )}
              </li>
            );
          })}
          {visible.length === 0 && (
            <li className="rounded-card border border-line bg-bone px-3 py-6 text-center text-sm text-ink-muted">
              {sorted.length === 0 ? t.empty : t.noResults}
            </li>
          )}
        </ul>
      )}

      {creating && <NewOrderSheet locale={locale} t={t} accounts={accounts} onClose={closeNew} onCreated={onCreated} />}
      {importing && <ImportSheet locale={locale} t={t} onClose={closeImport} onImported={onCreated} />}
      {open && (
        <OrderSheet locale={locale} t={t} methods={accounts.methods} order={open} customerName={customerName(open)} onClose={closeOrderSheet} />
      )}
    </section>
  );
}
