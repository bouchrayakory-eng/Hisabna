import { formatMRU } from "@/lib/money";
import type { Locale } from "@/i18n/config";

type Tone = "neutral" | "debt" | "payment";

const toneClass: Record<Tone, string> = {
  neutral: "text-ink",
  debt: "text-debt",
  payment: "text-payment",
};

type Props = {
  amount: number;
  locale: Locale;
  tone?: Tone;
  /** Muestra +/− explícito (útil para movimientos). */
  signed?: boolean;
  className?: string;
};

/**
 * Importes siempre en tabular-nums y aislados en LTR, también dentro de texto RTL:
 * evita que el signo o "MRU" salten de lado en árabe.
 */
export function MoneyText({ amount, locale, tone = "neutral", signed, className = "" }: Props) {
  return (
    <span
      dir="ltr"
      className={`inline-block whitespace-nowrap font-medium tabular-nums [unicode-bidi:isolate] ${toneClass[tone]} ${className}`}
    >
      {formatMRU(amount, locale, { signed })}
    </span>
  );
}
