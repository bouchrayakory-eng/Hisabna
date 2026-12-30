/** UTF-8 BOM: sin él Excel abre el CSV en ANSI y rompe el árabe, los acentos del español y del francés. */
export const CSV_BOM = "\uFEFF";

export type CsvValue = string | number | null | undefined;

/**
 * Celda de texto de un CSV (RFC 4180):
 *  - se entrecomilla si contiene coma, punto y coma, comillas dobles o saltos de línea, y las comillas se duplican;
 *  - anti-inyección de fórmulas: un texto libre que empieza por = + - @ (o tabulador/CR) se antepone con `'`
 *    para que Excel no lo ejecute (nombres de clientes y notas los escribe el usuario);
 *  - `text: true` (teléfonos, referencias de pago): si son solo dígitos con ceros a la izquierda o de 12+ cifras,
 *    Excel les quitaría los ceros o los pasaría a notación científica, así que se emiten como `="valor"`.
 * Los números se emiten tal cual (sin separador de miles ni símbolo de moneda).
 */
export function toCsvCell(value: CsvValue, opts: { text?: boolean } = {}): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "number") return Number.isFinite(value) ? String(value) : "";
  let s = value;
  if (opts.text && /^\d+$/.test(s) && (s.startsWith("0") || s.length >= 12)) return `="${s}"`;
  if (/^[=+\-@\t\r]/.test(s) && !(opts.text && /^\+?\d[\d ]*$/.test(s))) s = `'${s}`;
  return /[",;\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/** Filas -> CSV con BOM y saltos CRLF. Cada fila es una lista de celdas ya formateadas con toCsvCell. */
export function toCsv(header: readonly string[], rows: readonly (readonly string[])[]): string {
  return CSV_BOM + [header.map((h) => toCsvCell(h)), ...rows].map((r) => r.join(",")).join("\r\n") + "\r\n";
}

const p2 = (n: number) => String(n).padStart(2, "0");

/** Fecha local AAAA-MM-DD (nombres de archivo). */
export function dateStamp(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())}`;
}

/** Fecha y hora local AAAA-MM-DD HH:mm, independiente del idioma de la interfaz; vacío si no hay fecha. */
export function dateTimeStamp(ms: number | undefined | null): string {
  if (ms === undefined || ms === null || !Number.isFinite(ms)) return "";
  const d = new Date(ms);
  return `${dateStamp(ms)} ${p2(d.getHours())}:${p2(d.getMinutes())}`;
}

/** Descarga un texto como archivo CSV (solo navegador). */
export function downloadCsv(filename: string, csv: string): void {
  const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}
