"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MoneyText } from "@/components/MoneyText";
import type { Locale } from "@/i18n/config";
import type { PublicOrderStrings } from "@/i18n/dictionaries";
import { normalizePhone } from "@/lib/money";
import { buildOrderMessage, buildOrderWhatsAppUrl, decodeCatalogSnapshot, type CatalogSnapshot } from "@/lib/orderLink";

const inputCls = "h-11 w-full rounded-card border border-line bg-bone px-3 text-base outline-none";

/** Página pública del cliente final: catálogo del enlace → mensaje estructurado de WhatsApp. */
export function PublicOrderView({ locale, t }: { locale: Locale; t: PublicOrderStrings }) {
  const [snap, setSnap] = useState<CatalogSnapshot | null | undefined>(undefined);
  const [qty, setQty] = useState<Record<string, number>>({});
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Mismo carrito → mismo id (reenviar no duplica el pedido); si cambia el carrito, id nuevo.
  const orderIdRef = useRef<string | null>(null);

  useEffect(() => {
    const read = () => setSnap(decodeCatalogSnapshot(window.location.hash));
    read();
    window.addEventListener("hashchange", read);
    return () => window.removeEventListener("hashchange", read);
  }, []);

  const lines = useMemo(
    () =>
      (snap?.i ?? [])
        .filter(([id]) => (qty[id] ?? 0) > 0)
        .map(([id, n, price]) => ({ productId: id, name: n, price, qty: qty[id] ?? 0 })),
    [snap, qty],
  );
  const total = lines.reduce((s, l) => s + l.price * l.qty, 0);

  if (snap === undefined) return null;
  if (snap === null) {
    return (
      <p role="alert" className="py-10 text-center text-ink-muted">
        {t.invalidLink}
      </p>
    );
  }

  function change(id: string, delta: number, max: number | null) {
    setError(null);
    orderIdRef.current = null;
    setQty((q) => {
      const next = Math.max(0, (q[id] ?? 0) + delta);
      return { ...q, [id]: max === null ? Math.min(next, 999) : Math.min(next, max) };
    });
  }

  function send() {
    if (!snap) return;
    const normalized = normalizePhone(phone);
    if (lines.length === 0) return setError(t.emptyCart);
    if (name.trim() === "") return setError(t.needName);
    if (normalized === null) return setError(t.needPhone);
    orderIdRef.current ??= crypto.randomUUID();
    const message = buildOrderMessage(
      { shopName: snap.n, buyerName: name.trim(), buyerPhone: normalized, lines, orderId: orderIdRef.current, bankilyPhone: snap.b },
      locale,
      t,
    );
    window.open(buildOrderWhatsAppUrl(snap.p, message), "_blank", "noopener,noreferrer");
  }

  return (
    <section>
      <h1 className="text-xl font-semibold">{snap.n}</h1>
      <p className="mt-1 text-sm text-ink-muted">{t.hint}</p>

      <ul className="mt-3 divide-y divide-line overflow-hidden rounded-card border border-line bg-bone">
        {snap.i.map(([id, pname, price, stock]) => {
          const q = qty[id] ?? 0;
          const soldOut = stock === 0;
          return (
            <li key={id} className="flex min-h-14 items-center justify-between gap-2 px-3 py-2">
              <div className="min-w-0">
                <div className="truncate text-[15px] font-medium leading-tight">{pname}</div>
                {soldOut ? (
                  <div className="text-xs text-debt">{t.soldOut}</div>
                ) : (
                  <MoneyText amount={price} locale={locale} className="text-xs !font-normal text-ink-muted" />
                )}
              </div>
              {!soldOut && (
                <div dir="ltr" className="flex shrink-0 items-center">
                  <button
                    type="button"
                    onClick={() => change(id, -1, stock)}
                    disabled={q === 0}
                    aria-label={`${t.remove}: ${pname}`}
                    className="grid size-11 place-items-center rounded-full text-xl disabled:opacity-30 active:bg-bone-strong"
                  >
                    −
                  </button>
                  <span className="w-8 text-center text-base font-semibold tabular-nums" aria-live="polite">
                    {q}
                  </span>
                  <button
                    type="button"
                    onClick={() => change(id, 1, stock)}
                    disabled={stock !== null && q >= stock}
                    aria-label={`${t.add}: ${pname}`}
                    className="grid size-11 place-items-center rounded-full text-xl disabled:opacity-30 active:bg-bone-strong"
                  >
                    +
                  </button>
                </div>
              )}
            </li>
          );
        })}
      </ul>

      <div className="mt-4 space-y-2">
        <input value={name} onChange={(e) => (setName(e.target.value), setError(null))} placeholder={t.yourName} aria-label={t.yourName} maxLength={60} autoComplete="name" className={inputCls} />
        <input value={phone} onChange={(e) => (setPhone(e.target.value), setError(null))} placeholder={t.yourPhone} aria-label={t.yourPhone} inputMode="tel" dir="ltr" autoComplete="tel" className={inputCls} />
      </div>

      <p role="alert" className="min-h-5 pt-2 text-sm text-debt">
        {error}
      </p>

      <div className="sticky bottom-0 -mx-4 mt-2 border-t border-line bg-paper px-4 pt-3" style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom))" }}>
        <div className="mb-2 flex items-baseline justify-between">
          <span className="text-sm text-ink-muted">{t.total}</span>
          <MoneyText amount={total} locale={locale} className="text-2xl font-semibold" />
        </div>
        <button type="button" onClick={send} className="min-h-[52px] w-full rounded-card bg-payment text-base font-semibold text-white active:opacity-90">
          {t.send}
        </button>
      </div>
    </section>
  );
}
