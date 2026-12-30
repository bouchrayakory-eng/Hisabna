"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MoneyText } from "@/components/MoneyText";
import { Sheet } from "@/components/ui/Sheet";
import type { Locale } from "@/i18n/config";
import type { OrdersStrings } from "@/i18n/dictionaries";
import { getDb, watch, type LocalOrder, type LocalProduct } from "@/lib/offline/db";
import { importOrder, OrderError } from "@/lib/offline/orders";
import { reconcileOrder } from "@/lib/orderReconcile";
import { parseOrderMessage } from "@/lib/orderLink";

type Props = { locale: Locale; t: OrdersStrings; onClose: () => void; onImported: (o: LocalOrder) => void };

/** Pega el mensaje del cliente, muestra qué se va a registrar y lo guarda. */
export function ImportSheet({ locale, t, onClose, onImported }: Props) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lockRef = useRef(false);
  const parsed = useMemo(() => (text.trim() === "" ? null : parseOrderMessage(text)), [text]);
  const [products, setProducts] = useState<LocalProduct[]>([]);
  const [reviewed, setReviewed] = useState(false);
  useEffect(() => watch(() => getDb().products.toArray(), setProducts), []);
  const rec = useMemo(() => (parsed ? reconcileOrder(parsed.lines, products) : null), [parsed, products]);
  const invalid = text.trim() !== "" && parsed === null;

  async function save() {
    if (!parsed || !rec || lockRef.current || (rec.needsReview && !reviewed)) return;
    lockRef.current = true;
    setBusy(true);
    setError(null);
    try {
      onImported(await importOrder({ ...parsed, lines: rec.lines.map((r) => r.line), priceAdjusted: rec.changes.length > 0 }));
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
          setReviewed(false);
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
      {parsed && rec && (
        <div className="mt-2">
          <p className="text-xs text-ink-muted">{t.importPreview}</p>
          <div className="mt-1 rounded-card border border-line bg-bone p-3 text-sm">
            <div className="flex items-baseline justify-between gap-2">
              <span className="truncate font-medium">{parsed.buyerName}</span>
              <span dir="ltr" className="shrink-0 text-xs tabular-nums text-ink-muted">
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
              <MoneyText amount={rec.total} locale={locale} className="font-semibold" />
            </div>
          </div>
        </div>
      )}
      {rec && rec.changes.length > 0 && (
        <div role="alert" className="mt-2 rounded-card border border-line bg-bone p-3 text-sm">
          <p className="font-semibold text-debt">{t.importDiffTitle}</p>
          <p className="text-xs text-ink-muted">{t.importDiffHint}</p>
          <ul className="mt-1 space-y-1">
            {rec.changes.map((r, i) => (
              <li key={i}>
                <span className="font-medium">{r.line.name}</span>
                <div className="flex flex-wrap gap-x-3 text-xs text-ink-muted">
                  <span>
                    {t.importPayloadPrice}: <MoneyText amount={r.payloadPrice} locale={locale} />
                  </span>
                  <span>
                    {t.importCatalogPrice}: <MoneyText amount={r.line.price} locale={locale} />
                  </span>
                </div>
              </li>
            ))}
          </ul>
          <div className="mt-1 flex justify-between border-t border-line pt-1 font-semibold">
            <span>{t.importDiffTotal}</span>
            <span dir="ltr">
              {rec.difference > 0 ? "+" : ""}
              <MoneyText amount={rec.difference} locale={locale} />
            </span>
          </div>
        </div>
      )}
      {rec && rec.needsReview && (
        <div role="alert" className="mt-2 rounded-card border border-line bg-bone p-3 text-sm">
          <p className="font-semibold text-debt">{t.importWarnTitle}</p>
          <ul className="mt-1 space-y-0.5">
            {rec.warnings.map((r, i) => (
              <li key={i}>
                {r.line.name} — {r.status === "missing" ? t.importMissing : t.importArchived}
              </li>
            ))}
          </ul>
          <label className="mt-2 flex items-center gap-2">
            <input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} className="h-5 w-5" />
            {t.importReviewConfirm}
          </label>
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
        disabled={!parsed || busy || (rec?.needsReview === true && !reviewed)}
        aria-busy={busy}
        className="mt-3 min-h-[52px] w-full rounded-card bg-primary text-base font-semibold text-primary-ink disabled:opacity-40"
      >
        {busy ? t.saving : t.importAction}
      </button>
    </Sheet>
  );
}
