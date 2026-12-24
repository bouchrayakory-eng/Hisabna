import type { EntryKind, PayMethod } from '../domain/types';
import {
  db as defaultDb, newClientTxId, notifyQueueChanged,
  type LedgerPayload, type LocalLedgerEntry, type OfflineDB,
} from './db';

export interface RecordLedgerInput {
  customerId: string;
  kind: EntryKind;
  /** Entero positivo en MRU. */
  amount: number;
  method?: PayMethod;
  orderId?: string;
  referenceCode?: string;
  note?: string;
}

export type RecordLedgerErrorCode =
  | 'invalid_amount' | 'customer_not_found' | 'method_required';

export class RecordLedgerError extends Error {
  constructor(readonly code: RecordLedgerErrorCode) {
    super(code);
    this.name = 'RecordLedgerError';
  }
}

export interface RecordLedgerResult {
  entry: LocalLedgerEntry;
  /** Saldo del cliente tras el asiento (>0 = el cliente debe). */
  balance: number;
}

/** Saldo derivado: Σ deuda − Σ pago, calculado sobre el ledger local. */
export async function computeBalance(customerId: string, database: OfflineDB = defaultDb): Promise<number> {
  let sum = 0;
  await database.ledger_entries.where('customerId').equals(customerId).each((e) => {
    sum += e.kind === 'debt' ? e.amount : -e.amount;
  });
  return sum;
}

/**
 * Guarda el asiento en local, recalcula el saldo del cliente y encola la
 * mutación, todo en UNA transacción: o se persiste todo o nada.
 */
export async function recordLedgerEntry(
  input: RecordLedgerInput,
  database: OfflineDB = defaultDb,
  now: () => number = Date.now,
): Promise<RecordLedgerResult> {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) throw new RecordLedgerError('invalid_amount');
  if (input.kind === 'payment' && input.method === undefined) throw new RecordLedgerError('method_required');

  const result = await database.transaction(
    'rw', database.customers, database.ledger_entries, database.sync_queue,
    async (): Promise<RecordLedgerResult> => {
      const customer = await database.customers.get(input.customerId);
      if (!customer) throw new RecordLedgerError('customer_not_found');

      const ts = now();
      const clientTxId = newClientTxId();
      const entry: LocalLedgerEntry = {
        id: crypto.randomUUID(),
        clientTxId,
        customerId: input.customerId,
        kind: input.kind,
        amount: input.amount,
        note: input.note ?? '',
        createdAt: ts,
        syncStatus: 'pending',
        ...(input.method !== undefined ? { method: input.method } : {}),
        ...(input.orderId !== undefined ? { orderId: input.orderId } : {}),
        ...(input.referenceCode !== undefined ? { referenceCode: input.referenceCode } : {}),
      };
      await database.ledger_entries.add(entry);

      // Recalcular desde el ledger (fuente de verdad), no incrementar: es idempotente.
      const balance = await computeBalance(input.customerId, database);
      await database.customers.update(input.customerId, { balance, updatedAt: ts });

      const payload: LedgerPayload = {
        client_tx_id: clientTxId,
        customer_id: input.customerId,
        order_id: input.orderId ?? null,
        entry_type: input.kind,
        amount_mru: input.amount,
        payment_method: input.method ?? null,
        reference_code: input.referenceCode ?? null,
        note: entry.note,
        needs_review: false,
        created_at: new Date(ts).toISOString(),
      };
      await database.sync_queue.add({
        clientTxId, entryId: entry.id, payload,
        status: 'pending', attempts: 0, nextAttemptAt: 0, createdAt: ts,
      });
      return { entry, balance };
    },
  );

  notifyQueueChanged(); // tras el commit: despierta al motor de sync
  return result;
}
