import { digitsOnly } from "./money";
import { entryStatus, type LocalLedgerEntry, type PaymentStatus } from "./offline/db";
import { normalizePaymentRef } from "./paymentRef";
import { normalizeText } from "./search";

/** Abono de Bankily aún sin verificar (no descuenta deuda hasta confirmarse). */
export const isBankilyPending = (e: LocalLedgerEntry): boolean =>
  e.kind === "payment" && e.method === "bankily" && entryStatus(e) === "pending_verification";

export type PaymentFilter = "all" | "bankily_pending";

export function applyPaymentFilter(entries: LocalLedgerEntry[], filter: PaymentFilter): LocalLedgerEntry[] {
  return filter === "bankily_pending" ? entries.filter(isBankilyPending) : entries;
}

export type StatusFilter = PaymentStatus | "all";
export const STATUS_FILTERS: readonly StatusFilter[] = ["pending_verification", "verified", "rejected", "all"];

export const applyStatusFilter = (entries: LocalLedgerEntry[], filter: StatusFilter): LocalLedgerEntry[] =>
  filter === "all" ? entries : entries.filter((e) => entryStatus(e) === filter);

/** Contadores por estado (los asientos anteriores al antifraude cuentan como verificados). */
export function statusCounts(entries: readonly LocalLedgerEntry[]): Record<StatusFilter, number> {
  const c: Record<StatusFilter, number> = { pending_verification: 0, verified: 0, rejected: 0, all: entries.length };
  for (const e of entries) c[entryStatus(e)]++;
  return c;
}

/**
 * Buscador de pagos: referencia (normalizada, parcial), nombre del cliente (todas las palabras, sin tildes)
 * o teléfono (≥ 2 dígitos contenidos). Consulta vacía = todo.
 */
export function makePaymentMatcher(query: string): (e: LocalLedgerEntry, customer: { name: string; phone: string } | undefined) => boolean {
  const q = normalizeText(query);
  if (q === "") return () => true;
  const words = q.split(/\s+/);
  const ref = normalizePaymentRef(query);
  const digits = digitsOnly(normalizePaymentRef(query));
  return (e, customer) => {
    if (ref.length >= 2 && (e.referenceCode ?? "").includes(ref)) return true;
    if (customer) {
      const name = normalizeText(customer.name);
      if (words.every((w) => name.includes(w))) return true;
      if (digits.length >= 2 && customer.phone.includes(digits)) return true;
    }
    return false;
  };
}
