import { localeMeta, type Locale } from "@/i18n/config";

export const CURRENCY = "MRU";

/**
 * Formatea un importe en MRU con dígitos latinos y separador de miles propio del locale.
 * El código de moneda se añade como sufijo literal para no depender de los símbolos de Intl.
 */
export function formatMRU(
  amount: number,
  locale: Locale,
  opts: { signed?: boolean } = {},
): string {
  const nf = new Intl.NumberFormat(localeMeta[locale].numberLocale, {
    useGrouping: "always", // es-ES no agrupa 4 dígitos por defecto
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
    signDisplay: opts.signed ? "exceptZero" : "auto",
  });
  return `${nf.format(amount)}\u00a0${CURRENCY}`;
}

/** Convierte dígitos árabes (٠-٩ / ۰-۹) a latinos. */
export function toLatinDigits(s: string): string {
  return s.replace(/[٠-٩۰-۹]/g, (ch) => {
    const code = ch.charCodeAt(0);
    return String(code >= 0x06f0 ? code - 0x06f0 : code - 0x0660);
  });
}

/** Solo dígitos latinos de un texto cualquiera (teclados árabes incluidos). */
export const digitsOnly = (s: string): string => toLatinDigits(s).replace(/\D/g, "");

/** Entero positivo en MRU o null. */
export function parseAmount(input: string): number | null {
  const d = digitsOnly(input);
  if (d === "") return null;
  const n = Number(d);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

/** Mauritania: 8 dígitos locales → prefijo 222. Devuelve null si no es plausible. */
export function normalizePhone(input: string): string | null {
  let d = digitsOnly(input);
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 8) d = "222" + d;
  return d.length >= 9 && d.length <= 15 ? d : null;
}
