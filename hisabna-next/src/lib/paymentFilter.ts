import { entryStatus, type LocalLedgerEntry } from "./offline/db";

/** Abono de Bankily aún sin verificar (no descuenta deuda hasta confirmarse). */
export const isBankilyPending = (e: LocalLedgerEntry): boolean =>
  e.kind === "payment" && e.method === "bankily" && entryStatus(e) === "pending_verification";

export type PaymentFilter = "all" | "bankily_pending";

export function applyPaymentFilter(entries: LocalLedgerEntry[], filter: PaymentFilter): LocalLedgerEntry[] {
  return filter === "bankily_pending" ? entries.filter(isBankilyPending) : entries;
}
