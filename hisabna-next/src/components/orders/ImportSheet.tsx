"use client";

import { useMemo, useRef, useState } from "react";
import { MoneyText } from "@/components/MoneyText";
import { Sheet } from "@/components/ui/Sheet";
import type { Locale } from "@/i18n/config";
import type { OrdersStrings } from "@/i18n/dictionaries";
import type { LocalOrder } from "@/lib/offline/db";
import { importOrder, OrderError, orderTotal } from "@/lib/offline/orders";
import { parseOrderMessage } from "@/lib/orderLink";

type Props = { locale: Locale; t: OrdersStrings; onClose: () => void; onImported: (o: LocalOrder) => void };

/** Pega el mensaje del cliente, muestra qué se va a registrar y lo guarda. */
export function ImportSheet({ locale, t, onClose, onImported }: Props) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lockRef = useRef(false);
  const parsed = useMemo(() => (text.trim() === "" ? null : parseOrderMessage(text)), [text]);
  const invalid = text.trim() !== "" && parsed === null;

  async function save() {
    if (!parsed || lockRef.current) return;
    lockRef.current = true;
    setBusy(true);
    setError(null);
    try {
      onImported(await importOrder(parsed));
    } catch (e) {
      setError(e instanceof OrderError ? t.errors[e.code] : t.errors.generic);
      lockRef.current = false;
      setBusy(false);
    }
  }

  return (
    <Sheet title={t.importTitle} closeLabel={t.close} onClose={onClose} busy={busy}>
      <p className="text-sm text-ink-muted">{t.importHint}</p>
      <textarea
        value={text}
        onChange={(e) => {
          setText(e.target.value);
          setError(null);
        }}
        placeholder={t.importPlaceholder}
        aria-label={t.importTitle}
        rows={4}
        className="mt-2 w-full rounded-card border border-line bg-bone p-3 text-base outline-none"
      />
      {invalid && (
        <p role="alert" className="pt-1 text-sm text-debt">
          {t.importInvalid}
        </p>
      )}
      {parsed && (
        <div className="mt-2">
          <p className="text-xs text-ink-muted">{t.importPreview}</p>
          <div className="mt-1 rounded-card border border-line bg-bone p-3 text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate font-medium">{parsed.buyerName}</span>
              <span dir="ltr" className="shrink-0 text-xs text-ink-muted">
                {parsed.buyerPhone}
              </span>
            </div>
            <ul className="mt-1 space-y-0.5">
              {parsed.lines.map((l, i) => (
                <li key={i} className="truncate">
                  <span dir="ltr" className="tabular-nums">
                    {l.qty} ×
                  </span>{" "}
                  {l.name}
                </li>
              ))}
            </ul>
            <div className="mt-1 flex justify-between border-t border-line pt-1 font-semibold">
              <span>{t.total}</span>
              <MoneyText amount={orderTotal(parsed.lines)} locale={locale} className="font-semibold" />
            </div>
          </div>
        </div>
      )}
      {error && (
        <p role="alert" className="pt-1 text-sm text-debt">
          {error}
        </p>
      )}
      <button
        type="button"
        onClick={save}
        disabled={!parsed || busy}
        aria-busy={busy}
        className="mt-3 min-h-[52px] w-full rounded-card bg-ink text-base font-semibold text-paper disabled:opacity-40"
      >
        {busy ? t.saving : t.importAction}
      </button>
    </Sheet>
  );
}
