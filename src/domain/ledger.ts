import type { LedgerEntry, Order, OrderLine, PayMethod, Settlement } from './types';

export const balanceOf = (entries: readonly LedgerEntry[], customerId: string): number =>
  entries.reduce(
    (acc, e) =>
      e.customerId !== customerId ? acc : e.kind === 'debt' ? acc + e.amount : acc - e.amount,
    0,
  );

export const totalOwed = (entries: readonly LedgerEntry[]): number => {
  const per = new Map<string, number>();
  for (const e of entries) {
    per.set(e.customerId, (per.get(e.customerId) ?? 0) + (e.kind === 'debt' ? e.amount : -e.amount));
  }
  let sum = 0;
  for (const b of per.values()) if (b > 0) sum += b;
  return sum;
};

export const orderTotal = (lines: readonly OrderLine[]): number =>
  lines.reduce((s, l) => s + l.price * l.qty, 0);

export interface CloseInput {
  customerId: string | null;
  lines: OrderLine[];
  settlement: Settlement;
  /** Solo para 'partial'. */
  partialPaid?: number;
  method?: PayMethod;
}

export type CloseError = 'empty' | 'customer_required' | 'invalid_partial' | 'method_required';
export type CloseResult =
  | { ok: true; order: Order; entries: LedgerEntry[] }
  | { ok: false; error: CloseError };

/**
 * Cierra un pedido sobre el mismo ledger:
 * - siempre asienta una deuda por el total (si hay cliente),
 * - y un pago por lo cobrado, de modo que el saldo neto = lo fiado.
 */
export function closeOrder(
  input: CloseInput,
  now: number,
  newId: () => string,
): CloseResult {
  const total = orderTotal(input.lines);
  if (input.lines.length === 0 || total <= 0) return { ok: false, error: 'empty' };
  if (input.settlement !== 'paid' && input.customerId === null) {
    return { ok: false, error: 'customer_required' };
  }

  let paid: number;
  if (input.settlement === 'paid') paid = total;
  else if (input.settlement === 'credit') paid = 0;
  else {
    const p = input.partialPaid ?? 0;
    if (!Number.isInteger(p) || p <= 0 || p >= total) return { ok: false, error: 'invalid_partial' };
    paid = p;
  }
  if (paid > 0 && input.method === undefined) return { ok: false, error: 'method_required' };

  const orderId = newId();
  const order: Order = {
    id: orderId,
    customerId: input.customerId,
    lines: input.lines,
    total,
    paid,
    settlement: input.settlement,
    createdAt: now,
    ...(input.method !== undefined && paid > 0 ? { method: input.method } : {}),
  };

  const entries: LedgerEntry[] = [];
  if (input.customerId !== null) {
    entries.push({
      id: newId(), customerId: input.customerId, kind: 'debt', amount: total,
      orderId, note: '', createdAt: now,
    });
    if (paid > 0 && input.method !== undefined) {
      entries.push({
        id: newId(), customerId: input.customerId, kind: 'payment', amount: paid,
        method: input.method, orderId, note: '', createdAt: now + 1,
      });
    }
  }
  return { ok: true, order, entries };
}
