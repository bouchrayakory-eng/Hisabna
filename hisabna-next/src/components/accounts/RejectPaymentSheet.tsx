"use client";

import { useState } from "react";
import { MoneyText } from "@/components/MoneyText";
import { Sheet } from "@/components/ui/Sheet";
import type { Locale } from "@/i18n/config";
import type { PaymentsStrings } from "@/i18n/dictionaries";
import { REJECT_REASONS, type RejectReason } from "@/lib/offline/db";

type Props = {
  locale: Locale;
  t: PaymentsStrings;
  customerName: string;
  amount: number;
  paymentRef: string | null;
  busy: boolean;
  error: string | null;
  onConfirm: (reason: RejectReason) => void;
  onCancel: () => void;
};

/** Rechazo de un pago: motivo breve obligatorio (un toque) + confirmación explícita. Cancelar tiene el foco. */
export function RejectPaymentSheet({ locale, t, customerName, amount, paymentRef, busy, error, onConfirm, onCancel }: Props) {
  const [reason, setReason] = useState<RejectReason | null>(null);
  return (
    <Sheet title={t.rejectTitle} closeLabel={t.cancel} onClose={onCancel} busy={busy}>
      <p className="flex flex-wrap items-baseline gap-x-2 text-sm">
        <bdi className="font-semibold">{customerName}</bdi>
        <MoneyText amount={amount} locale={locale} className="font-bold" />
        {paymentRef && (
          <span dir="ltr" className="font-mono text-xs text-ink-muted [unicode-bidi:isolate]">
            {paymentRef}
          </span>
        )}
      </p>
      <p className="mt-3 text-sm text-ink-muted">{t.rejectWarning}</p>

      <div role="radiogroup" aria-label={t.rejectReasonLabel} className="mt-3 grid gap-1.5">
        <p className="text-xs font-semibold text-ink-muted">{t.rejectReasonLabel}</p>
        {REJECT_REASONS.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={reason === r}
            onClick={() => setReason(r)}
            className={`min-h-11 rounded-card border px-3 text-start text-sm font-medium ${
              reason === r ? "border-ink bg-ink text-paper" : "border-line bg-bone active:bg-bone-strong"
            }`}
          >
            {t.reasons[r]}
          </button>
        ))}
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          autoFocus
          disabled={busy}
          onClick={onCancel}
          className="min-h-[52px] rounded-card border border-line text-sm font-semibold active:bg-bone-strong disabled:opacity-40"
        >
          {t.cancel}
        </button>
        <button
          type="button"
          disabled={busy || reason === null}
          onClick={() => reason && onConfirm(reason)}
          className="min-h-[52px] rounded-card border border-debt bg-paper text-sm font-semibold text-debt active:bg-debt-soft disabled:opacity-40"
        >
          {t.confirmReject}
        </button>
      </div>
      {error && (
        <p role="alert" className="mt-3 text-sm text-debt">
          {error}
        </p>
      )}
    </Sheet>
  );
}
