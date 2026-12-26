export type RelativeUnit = "second" | "minute" | "hour" | "day";

/** Unidad y valor (negativo = pasado) para tiempos recientes; null si pasó una semana o más (mejor fecha absoluta). */
export function relativeParts(diffMs: number): { value: number; unit: RelativeUnit } | null {
  const past = Math.max(0, diffMs);
  const min = 60_000;
  if (past < min) return { value: 0, unit: "second" }; // "ahora"
  if (past < 60 * min) return { value: -Math.floor(past / min), unit: "minute" };
  if (past < 24 * 60 * min) return { value: -Math.floor(past / (60 * min)), unit: "hour" };
  if (past < 7 * 24 * 60 * min) return { value: -Math.floor(past / (24 * 60 * min)), unit: "day" };
  return null;
}

/** "hace 5 min" / "il y a 5 min" / "قبل 5 دقائق"; fecha corta a partir de 7 días. Dígitos latinos (locale con nu-latn). */
export function formatRelative(ts: number, now: number, numberLocale: string): string {
  const parts = relativeParts(now - ts);
  if (!parts) return new Intl.DateTimeFormat(numberLocale, { dateStyle: "short" }).format(ts);
  return new Intl.RelativeTimeFormat(numberLocale, { numeric: "auto", style: "short" }).format(parts.value, parts.unit);
}
