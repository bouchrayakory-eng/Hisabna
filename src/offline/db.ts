import Dexie, { type EntityTable } from 'dexie';
import type { Customer, EntryKind, Order, PayMethod, Product } from '../domain/types';

/** Estado de sincronización de un registro local. */
export type SyncStatus = 'pending' | 'synced' | 'needs_review';

/** Cliente local con saldo derivado (Σ deuda − Σ pago), cacheado para lecturas instantáneas. */
export interface LocalCustomer extends Customer {
  /** Derivado del ledger local; nunca se escribe a mano. */
  balance: number;
  updatedAt: number;
}

export interface LocalProduct extends Product {
  updatedAt: number;
}

export interface LocalOrder extends Order {
  syncStatus: SyncStatus;
}

export interface LocalLedgerEntry {
  id: string;
  /** Clave de idempotencia (uuid) enviada al servidor. */
  clientTxId: string;
  customerId: string;
  orderId?: string;
  kind: EntryKind;
  /** Entero en MRU. */
  amount: number;
  method?: PayMethod;
  referenceCode?: string;
  note: string;
  createdAt: number;
  syncStatus: SyncStatus;
  /** Motivo si el servidor lo rechazó o hubo conflicto. */
  reviewReason?: string;
}

export type QueueStatus = 'pending' | 'sending' | 'needs_review';

export interface LedgerPayload {
  client_tx_id: string;
  customer_id: string;
  order_id: string | null;
  entry_type: EntryKind;
  amount_mru: number;
  payment_method: PayMethod | null;
  reference_code: string | null;
  note: string;
  needs_review: false;
  /** ISO, hora del dispositivo. */
  created_at: string;
}

export interface SyncQueueItem {
  /** Autoincremental: define el orden FIFO de envío. */
  seq?: number;
  clientTxId: string;
  entryId: string;
  payload: LedgerPayload;
  status: QueueStatus;
  attempts: number;
  /** No reintentar antes de este instante (backoff). */
  nextAttemptAt: number;
  /** Marca de reclamo: permite recuperar ítems 'sending' huérfanos. */
  sendingAt?: number;
  lastError?: string;
  createdAt: number;
}

export class OfflineDB extends Dexie {
  customers!: EntityTable<LocalCustomer, 'id'>;
  products!: EntityTable<LocalProduct, 'id'>;
  orders!: EntityTable<LocalOrder, 'id'>;
  ledger_entries!: EntityTable<LocalLedgerEntry, 'id'>;
  sync_queue!: EntityTable<SyncQueueItem, 'seq'>;

  constructor(name = 'hisabna-offline') {
    super(name);
    this.version(1).stores({
      customers: 'id, phone, updatedAt',
      products: 'id, active',
      orders: 'id, customerId, createdAt, syncStatus',
      ledger_entries: 'id, &clientTxId, customerId, [customerId+createdAt], syncStatus',
      sync_queue: '++seq, &clientTxId, status, nextAttemptAt',
    });
  }
}

export const db = new OfflineDB();

/** Genera la clave de idempotencia de una mutación. */
export const newClientTxId = (): string => crypto.randomUUID();

// --- Notificación mínima "hay trabajo en la cola" (evita ciclo db ↔ syncEngine) ---
const queueListeners = new Set<() => void>();
export const onQueueChanged = (cb: () => void): (() => void) => {
  queueListeners.add(cb);
  return () => queueListeners.delete(cb);
};
export const notifyQueueChanged = (): void => {
  for (const cb of queueListeners) cb();
};
