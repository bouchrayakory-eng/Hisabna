"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { CustomerPicker } from "@/components/accounts/CustomerPicker";
import { MoneyText } from "@/components/MoneyText";
import { Sheet } from "@/components/ui/Sheet";
import type { Locale } from "@/i18n/config";
import type { AccountsStrings, OrdersStrings } from "@/i18n/dictionaries";
import { getDb, watch, type LocalCustomer, type LocalOrder, type LocalProduct } from "@/lib/offline/db";
import { createOrder, OrderError } from "@/lib/offline/orders";

type Props = {
  locale: Locale;
  t: OrdersStrings;
  accounts: AccountsStrings;
  onClose: () => void;
  onCreated: (o: LocalOrder) => void;
};

/** Pedido de mostrador: elegir (o dar de alta) el cliente y sumar productos del catálogo activo. */
export function NewOrderSheet({ locale, t, accounts, onClose, onCreated }: Props) {
  const [customers, setCustomers] = useState<LocalCustomer[]>([]);
  const [products, setProducts] = useState<LocalProduct[] | null>(null);
  const [customer, setCustomer] = useState<LocalCustomer | null>(null);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lockRef = useRef(false);

  useEffect(() => watch(() => getDb().customers.toArray(), setCustomers), []);
  useEffect(() => watch(async () => (await getDb().products.toArray()).filter((p) => p.active), setProducts), []);

  const sorted = useMemo(() => [...(products ?? [])].sort((a, b) => a.name.localeCompare(b.name)), [products]);
  const total = sorted.reduce((s, p) => s + p.price * (qty[p.id] ?? 0), 0);
  const chosen = sorted.filter((p) => (qty[p.id] ?? 0) > 0);

  const step = (p: LocalProduct, d: 1 | -1) =>
    setQty((q) => {
      const max = p.stock === null ? 999 : p.stock;
      return { ...q, [p.id]: Math.min(max, Math.max(0, (q[p.id] ?? 0) + d)) };
    });

  async function save() {
    if (!customer || chosen.length === 0 || lockRef.current) return;
    lockRef.current = true;
    setBusy(true);
    setError(null);
    try {
      onCreated(await createOrder({ customerId: customer.id, lines: chosen.map((p) => ({ productId: p.id, qty: qty[p.id]! })) }));
    } catch (e) {
      setError(e instanceof OrderError ? t.errors[e.code] : t.errors.generic);
      lockRef.current = false;
      setBusy(false);
    }
  }

  return (
    <Sheet title={t.newTitle} closeLabel={t.close} onClose={onClose} busy={busy}>
      {customer === null ? (
        <CustomerPicker t={accounts} customers={customers} onPick={setCustomer} />
      ) : (
        <>
          <div className="flex items-center justify-between gap-3 rounded-card border border-line bg-bone px-3 py-2">
            <span className="min-w-0">
              <bdi className="block truncate text-sm font-semibold">{customer.name}</bdi>
              {customer.phone !== "" && (
                <span dir="ltr" className="block text-xs tabular-nums text-ink-muted [unicode-bidi:isolate]">
                  +{customer.phone}
                </span>
              )}
            </span>
            <button type="button" disabled={busy} onClick={() => setCustomer(null)} className="min-h-11 shrink-0 px-2 text-sm underline underline-offset-2">
              {accounts.changeCustomer}
            </button>
          </div>

          <h3 className="mt-3 text-xs font-semibold text-ink-muted">{t.newProductsLabel}</h3>
          <ul className="mt-1 divide-y divide-line overflow-hidden rounded-card border border-line bg-bone">
            {sorted.map((p) => {
              const q = qty[p.id] ?? 0;
              const soldOut = p.stock === 0;
              return (
                <li key={p.id} className="flex items-center justify-between gap-2 px-3 py-1.5">
                  <span className="min-w-0">
                    <bdi className="block truncate text-sm font-medium">{p.name}</bdi>
                    <MoneyText amount={p.price} locale={locale} className="text-xs text-ink-muted" />
                  </span>
                  <span className="flex shrink-0 items-center gap-1" dir="ltr">
                    <button type="button" disabled={busy || q === 0} onClick={() => step(p, -1)} aria-label={`${t.qtyLess}: ${p.name}`} className="grid size-11 place-items-center rounded-full border border-line bg-paper text-lg disabled:opacity-30">
                      −
                    </button>
                    <span className="w-7 text-center text-base font-semibold tabular-nums">{q}</span>
                    <button type="button" disabled={busy || soldOut || (p.stock !== null && q >= p.stock)} onClick={() => step(p, 1)} aria-label={`${t.qtyMore}: ${p.name}`} className="grid size-11 place-items-center rounded-full border border-line bg-paper text-lg disabled:opacity-30">
                      +
                    </button>
                  </span>
                </li>
              );
            })}
            {products !== null && sorted.length === 0 && <li className="px-3 py-4 text-center text-sm text-ink-muted">{t.newNoProducts}</li>}
          </ul>

          <div className="mt-3 flex items-baseline justify-between gap-3">
            <span className="text-sm text-ink-muted">{t.total}</span>
            <MoneyText amount={total} locale={locale} className="text-xl font-bold" />
          </div>
          <p role="alert" className="min-h-5 pt-1 text-sm text-debt">
            {error}
          </p>
          <button
            type="button"
            disabled={busy || chosen.length === 0}
            onClick={() => void save()}
            className="min-h-[52px] w-full rounded-card bg-primary text-base font-semibold text-primary-ink active:opacity-90 disabled:opacity-40"
          >
            {t.newCreate}
          </button>
        </>
      )}
    </Sheet>
  );
}
