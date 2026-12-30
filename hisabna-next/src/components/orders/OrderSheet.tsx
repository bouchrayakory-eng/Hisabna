"use client";

import { useRef, useState } from "react";
import { MoneyText } from "@/components/MoneyText";
import { Sheet } from "@/components/ui/Sheet";
import type { Locale } from "@/i18n/config";
import type { AccountsStrings, OrdersStrings } from "@/i18n/dictionaries";
import { PAY_METHODS, type LocalOrder, type PayMethod, type Settlement } from "@/lib/offline/db";
import { closeOrder, OrderError, orderStatus } from "@/lib/offline/orders";
import { isolateLtr } from "@/lib/bidi";
import { formatMRU, digitsOnly, parseAmount } from "@/lib/money";

type Props = {
  locale: Locale;
  t: OrdersStrings;
  methods: AccountsStrings["methods"];
  order: LocalOrder;
  customerName: string;
  onClose: () => void;
};

const SETTLEMENTS: Settlement[] = ["paid", "partial", "credit"];

export function OrderSheet({ locale, t, methods, order, customerName, onClose }: Props) {
  const closed = order.closedAt !== undefined;
  const [settlement, setSettlement] = useState<Settlement>("paid");
  const [partial, setPartial] = useState("");
  const [method, setMethod] = useState<PayMethod>("cash");
  const [reference, setReference] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lockRef = useRef(false);

  const partialAmount = parseAmount(partial);
  const paidNow = settlement === "paid" ? order.total : settlement === "partial" ? (partialAmount ?? 0) : 0;
  const remaining = order.total - paidNow;
  const needsMethod = settlement !== "credit";
  const canConfirm = !busy && (settlement !== "partial" || (partialAmount !== null && partialAmount < order.total));

  async function confirm() {
    if (lockRef.current) return; // doble tap
    lockRef.current = true;
    setBusy(true);
    setError(null);
    try {
      await closeOrder({
        orderId: order.id,
        settlement,
        ...(settlement === "partial" ? { partialPaid: partialAmount ?? 0 } : {}),
        ...(needsMethod ? { method } : {}),
        ...(needsMethod && method !== "cash" && reference.trim() ? { reference } : {}),
      });
      // No cerramos el sheet: el pedido (en vivo) pasa a mostrar su resumen de cierre.
    } catch (e) {
      setError(e instanceof OrderError ? t.errors[e.code] : t.errors.generic);
    } finally {
      lockRef.current = false;
      setBusy(false);
    }
  }

  const status = orderStatus(order);

  return (
    <Sheet title={t.orderTitle} closeLabel={t.close} onClose={onClose} busy={busy}>
      <div className="flex items-baseline justify-between gap-2">
        <span className="truncate text-sm font-medium">{customerName}</span>
        <span dir="ltr" className="shrink-0 text-xs tabular-nums text-ink-muted">
          +{order.buyerPhone}
        </span>
      </div>

      <ul className="mt-2 divide-y divide-line overflow-hidden rounded-card border border-line bg-bone text-sm">
        {order.lines.map((l, i) => (
          <li key={i} className="flex items-center justify-between gap-3 px-3 py-2">
            <span className="min-w-0 truncate">
              <span dir="ltr" className="tabular-nums">
                {l.qty} ×
              </span>{" "}
              {l.name}
            </span>
            <MoneyText amount={l.price * l.qty} locale={locale} className="shrink-0 !font-normal" />
          </li>
        ))}
        <li className="flex items-center justify-between px-3 py-2 font-semibold">
          <span>{t.total}</span>
          <MoneyText amount={order.total} locale={locale} className="font-semibold" />
        </li>
      </ul>

      {closed ? (
        <dl className="mt-3 space-y-1 text-sm">
          <div className="flex justify-between">
            <dt className="text-ink-muted">{t.closedOn}</dt>
            <dd dir="ltr">{new Date(order.closedAt ?? 0).toLocaleString(locale === "ar" ? "ar-MR-u-nu-latn" : locale)}</dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-muted">{t.paidAmount}</dt>
            <dd>
              <MoneyText amount={order.paid} locale={locale} tone={order.paid > 0 ? "payment" : "neutral"} />
            </dd>
          </div>
          <div className="flex justify-between">
            <dt className="text-ink-muted">{t.remaining}</dt>
            <dd>
              <MoneyText amount={order.total - order.paid} locale={locale} tone={status === "paid" ? "neutral" : "debt"} />
            </dd>
          </div>
          {order.method && (
            <div className="flex justify-between">
              <dt className="text-ink-muted">{t.method}</dt>
              <dd>{methods[order.method]}</dd>
            </div>
          )}
        </dl>
      ) : (
        <div className="mt-3">
          <div role="radiogroup" aria-label={t.settlementLabel} className="grid grid-cols-3 gap-1 rounded-card border border-line bg-bone p-1">
            {SETTLEMENTS.map((s) => {
              const active = settlement === s;
              return (
                <button
                  key={s}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => {
                    setSettlement(s);
                    setError(null);
                  }}
                  className={`min-h-11 rounded-lg text-sm font-semibold ${
                    active ? `${s === "credit" ? "bg-debt" : "bg-payment"} text-white` : "text-ink-muted active:bg-bone-strong"
                  }`}
                >
                  {t.settlement[s]}
                </button>
              );
            })}
          </div>

          {settlement === "partial" && (
            <input
              value={partial === "" ? "" : Number(partial).toLocaleString("en-US")}
              onChange={(e) => {
                setPartial(digitsOnly(e.target.value).replace(/^0+/, "").slice(0, 9));
                setError(null);
              }}
              inputMode="numeric"
              dir="ltr"
              autoComplete="off"
              placeholder={t.partialAmount}
              aria-label={t.partialAmount}
              className="mt-2 h-14 w-full rounded-card border border-line bg-bone px-3 text-end text-2xl font-semibold tabular-nums outline-none"
            />
          )}

          {needsMethod && (
            <div className="mt-2">
              <div role="radiogroup" aria-label={t.method} className="grid grid-cols-4 gap-1.5">
                {PAY_METHODS.map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={method === m}
                    onClick={() => setMethod(m)}
                    className={`min-h-11 truncate rounded-card border px-1 text-[13px] font-medium ${
                      method === m ? "border-payment bg-payment-soft text-payment" : "border-line bg-bone text-ink-muted active:bg-bone-strong"
                    }`}
                  >
                    {methods[m]}
                  </button>
                ))}
              </div>
              {method !== "cash" && (
                <input
                  value={reference}
                  onChange={(e) => setReference(e.target.value)}
                  placeholder={t.referenceOptional}
                  aria-label={t.reference}
                  dir="ltr"
                  maxLength={64}
                  autoComplete="off"
                  className="mt-2 h-11 w-full rounded-card border border-line bg-bone px-3 text-base outline-none"
                />
              )}
            </div>
          )}

          <p className="mt-2 text-sm text-ink-muted">
            {settlement === "paid" ? t.paidNote : t.creditNote.replace("{amount}", isolateLtr(formatMRU(remaining, locale)))}
          </p>
          <p role="alert" className="min-h-5 pt-1 text-sm text-debt">
            {error}
          </p>
          <button
            type="button"
            onClick={confirm}
            disabled={!canConfirm}
            aria-busy={busy}
            className={`mt-1 min-h-[52px] w-full rounded-card text-base font-semibold text-white disabled:opacity-40 ${
              settlement === "credit" ? "bg-debt" : "bg-payment"
            }`}
          >
            {busy ? t.saving : t.confirm}
          </button>
        </div>
      )}
    </Sheet>
  );
}
