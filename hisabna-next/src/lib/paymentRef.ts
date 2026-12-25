const ARABIC_INDIC = "٠١٢٣٤٥٦٧٨٩";
const EXT_ARABIC_INDIC = "۰۱۲۳۴۵۶۷۸۹";

/**
 * Forma canónica de un número de recibo/transacción: sin espacios (ni invisibles), cifras ASCII
 * y mayúsculas. Dos referencias son "la misma" si y solo si su forma canónica coincide.
 * Devuelve "" si no hay referencia. DEBE coincidir con la normalización del RPC (supabase/payment_antifraud.sql).
 */
export function normalizePaymentRef(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .normalize("NFKC")
    .replace(/[٠-٩]/g, (d) => String(ARABIC_INDIC.indexOf(d)))
    .replace(/[۰-۹]/g, (d) => String(EXT_ARABIC_INDIC.indexOf(d)))
    .replace(/[\s\u200B-\u200F\u202A-\u202E\u2066-\u2069\uFEFF]+/g, "")
    .toUpperCase();
}
