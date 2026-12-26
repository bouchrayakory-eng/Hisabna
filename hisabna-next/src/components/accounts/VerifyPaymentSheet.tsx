"use client";

import { MoneyText } from "@/components/MoneyText";
import { Sheet } from "@/components/ui/Sheet";
import type { Locale } from "@/i18n/config";
import type { PaymentsStrings } from "@/i18n/dictionaries";

type Props = {
  locale: Locale;
  t: PaymentsStrings;
  customerName: string;
  amount: number;
  /** payment_ref ya normalizado; null/"" si el pago no lo tiene. */
  paymentRef: string | null;
  busy: boolean;
  error: string | null;
  onConfirm: () => void;
  onCancel: () => void;
};

/**
 * Confirmación específica de "Verificar pago" (Bankily): muestra qué se va a verificar y sus consecuencias.
 * Cancelar tiene el foco por defecto y va separado de Confirmar para que un toque descuidado nunca
 * descuente deuda. Rechazar tiene su propia confirmación (RejectPaymentSheet).
 */
export function VerifyPaymentSheet({ locale, t, customerName, amount, paymentRef, busy, error, onConfirm, onCancel }: Props) {
  return (
    <Sheet title={t.verifyTitle} closeLabel={t.cancel} onClose={onCancel} busy={busy}>
      <dl className="divide-y divide-line overflow-hidden rounded-card border border-line bg-bone text-sm">
        <div className="flex items-baseline justify-between gap-3 px-3 py-2.5">
          <dt className="shrink-0 text-ink-muted">{t.verifyCustomer}</dt>
          <dd className="min-w-0 truncate font-semibold">
            <bdi>{customerName}</bdi>
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 px-3 py-2.5">
          <dt className="shrink-0 text-ink-muted">{t.verifyAmount}</dt>
          <dd>
            <MoneyText amount={amount} locale={locale} className="text-lg font-bold" />
          </dd>
        </div>
        <div className="flex items-baseline justify-between gap-3 px-3 py-2.5">
          <dt className="shrink-0 text-ink-muted">{t.verifyRef}</dt>
          <dd className="min-w-0">
            {paymentRef ? (
              <span dir="ltr" className="block font-mono max-w-full truncate font-semibold [unicode-bidi:isolate]">
                {paymentRef}
              </span>
            ) : (
              <span className="text-ink-muted">{t.verifyNoRef}</span>
            )}
          </dd>
        </div>
      </dl>

      <p role="note" className="mt-3 rounded-card border border-s-4 border-line border-s-amber bg-debt-soft/40 px-3 py-2.5 text-sm">
        {t.verifyWarning}
      </p>

      <button
        type="button"
        disabled={busy}
        onClick={onConfirm}
        className="mt-4 min-h-14 w-full rounded-card bg-payment text-base font-semibold text-white active:opacity-90 disabled:opacity-40"
      >
        {t.confirmVerification}
      </button>

      <button
        type="button"
        autoFocus
        disabled={busy}
        onClick={onCancel}
        className="mt-5 min-h-12 w-full rounded-card border border-line text-sm font-medium active:bg-bone-strong disabled:opacity-40"
      >
        {t.cancel}
      </button>

      {error && (
        <p role="alert" className="mt-3 text-sm text-debt">
          {error}
        </p>
      )}
    </Sheet>
  );
}
