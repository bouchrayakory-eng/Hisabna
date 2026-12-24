const ARABIC_INDIC = '٠١٢٣٤٥٦٧٨٩';
const EXT_ARABIC_INDIC = '۰۱۲۳۴۵۶۷۸۹';

/** Convierte dígitos árabes (٠-٩ / ۰-۹) a latinos. */
export function toLatinDigits(s: string): string {
  return s.replace(/[٠-٩۰-۹]/g, (ch) => {
    const a = ARABIC_INDIC.indexOf(ch);
    return String(a >= 0 ? a : EXT_ARABIC_INDIC.indexOf(ch));
  });
}

/** Entero positivo o null. Acepta teclados árabes y separadores. */
export function parseAmount(input: string): number | null {
  const digits = toLatinDigits(input).replace(/[^\d]/g, '');
  if (digits === '') return null;
  const n = Number(digits);
  return Number.isSafeInteger(n) && n > 0 ? n : null;
}

const nf = new Intl.NumberFormat('en-US', { useGrouping: true });
/** Siempre dígitos latinos, en cualquier idioma de UI. */
export const formatMRU = (n: number): string => nf.format(n);

/** Mauritania: 8 dígitos locales → +222. Devuelve null si no es plausible. */
export function normalizePhone(input: string): string | null {
  let d = toLatinDigits(input).replace(/[^\d]/g, '');
  if (d.startsWith('00')) d = d.slice(2);
  if (d.length === 8) d = '222' + d;
  return d.length >= 9 && d.length <= 15 ? d : null;
}
