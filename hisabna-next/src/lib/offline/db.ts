import Dexie, { liveQuery, type EntityTable } from "dexie";
import { normalizePaymentRef } from "../paymentRef";
import { customerQueueItem, orderQueueItem } from "./syncQueue";

export type PayMethod = "bankily" | "masrvi" | "sedad" | "cash";
export const PAY_METHODS: readonly PayMethod[] = ["bankily", "masrvi", "sedad", "cash"];
export type EntryKind = "debt" | "payment";
/** Antifraude: solo los pagos `verified` descuentan saldo. Ausente (datos antiguos) equivale a `verified`. */
export type PaymentStatus = "pending_verification" | "verified" | "rejected";
export const PAYMENT_STATUSES: readonly PaymentStatus[] = ["pending_verification", "verified", "rejected"];

/** Cliente local con saldo derivado del ledger (>0 = el cliente debe). */
export type LocalCustomer = {
  id: string;
  name: string;
  /** Solo dígitos con prefijo país (p. ej. 22244000000). Cadena vacía si no se informó. */
  phone: string;
  /** Notas libres del alta rápida. */
  notes?: string;
  balance: number;
  updatedAt: number;
  /** Id asignado por el servidor tras confirmar el upsert por client_customer_id. */
  serverId?: string;
};

export type LocalLedgerEntry = {
  id: string;
  /** Clave de idempotencia enviada al servidor. */
  clientTxId: string;
  customerId: string;
  /** Pedido al que está vinculado el asiento (cierre de pedido). */
  orderId?: string;
  kind: EntryKind;
  /** Entero en MRU. */
  amount: number;
  method?: PayMethod;
  /** Número de recibo/transacción (payment_ref), SIEMPRE normalizado (ver paymentRef.ts). */
  referenceCode?: string;
  note: string;
  createdAt: number;
  syncStatus: "pending" | "synced" | "needs_review";
  /** Solo abonos. Ausente = `verified` (compatibilidad con datos anteriores al antifraude). */
  status?: PaymentStatus;
  /** Cuándo se confirmó/rechazó (epoch ms). */
  verifiedAt?: number;
  /** Id del usuario con sesión que confirmó/rechazó, si había sesión. */
  verifiedBy?: string;
  /** Motivo por el que el servidor no aceptó el asiento (p. ej. duplicate_payment_ref). */
  syncError?: string | undefined;
};

/** Estado efectivo de un asiento (los anteriores al antifraude cuentan como verificados). */
export const entryStatus = (e: Pick<LocalLedgerEntry, "status">): PaymentStatus => e.status ?? "verified";

export type LocalProduct = {
  id: string;
  name: string;
  /** Entero en MRU. */
  price: number;
  /** null = sin control de stock. */
  stock: number | null;
  active: boolean;
  updatedAt: number;
};

export type OrderLine = { productId: string; name: string; price: number; qty: number };
export type Settlement = "paid" | "partial" | "credit";

export type LocalOrder = {
  id: string;
  customerId: string | null;
  buyerName: string;
  buyerPhone: string;
  lines: OrderLine[];
  total: number;
  /** Cobrado en el cierre (0 mientras esté abierto o si se fió todo). */
  paid: number;
  method?: PayMethod;
  settlement?: Settlement;
  /** Presente cuando el pedido ya se cerró (no se puede cerrar dos veces). */
  closedAt?: number;
  createdAt: number;
  /** Id del pedido en el mensaje importado: evita registrar dos veces el mismo mensaje. */
  sourceId?: string;
  /** Id asignado por el servidor tras confirmar el upsert por client_order_id. */
  serverId?: string;
};

export type SettingRow = { key: string; value: string };

export type LedgerPayload = {
  client_tx_id: string;
  customer_id: string;
  order_id: string | null;
  entry_type: EntryKind;
  amount_mru: number;
  payment_method: PayMethod | null;
  reference_code: string | null;
  note: string;
  created_at: string;
  status: PaymentStatus;
  verified_at: string | null;
};

/**
 * Cambio posterior de un abono ya encolado: confirmar, rechazar o corregir la referencia.
 * Lleva el estado completo (no un delta), así que reenviarlo es idempotente.
 */
export type PaymentUpdatePayload = {
  client_tx_id: string;
  /** client_tx_id del asiento original: identifica la fila en el servidor. */
  ledger_client_tx_id: string;
  status: PaymentStatus;
  reference_code: string | null;
  verified_at: string | null;
};

/**
 * Los payloads encolados llevan ids LOCALES en customer_id / order_id; el ejecutor de sync
 * los sustituye por los ids del servidor justo antes de enviar.
 */
export type CustomerPayload = {
  client_tx_id: string;
  client_customer_id: string;
  name: string;
  phone: string;
  /** Opcional. El RPC actual no lo lee aún (se ignora); se envía para cuando lo admita. */
  notes?: string;
  created_at: string;
};

export type OrderPayload = {
  client_tx_id: string;
  client_order_id: string;
  customer_id: string | null;
  status: "pending" | "completed";
  total_mru: number;
  paid_mru: number;
  settlement: Settlement | null;
  payment_method: PayMethod | null;
  items: OrderLine[];
  buyer_name: string;
  buyer_phone: string;
  source_id: string | null;
  created_at: string;
  closed_at: string | null;
};

export type SyncEntity = "customer" | "order" | "ledger" | "ledger_status";
export type SyncStatus = "pending" | "syncing" | "synced" | "conflict";

type SyncQueueBase = {
  /** Autoincremental: orden FIFO de envío. */
  seq?: number;
  /** Id local de la entidad (cliente, pedido o asiento). */
  entityId: string;
  /** Único. Clave de idempotencia de la operación. */
  clientTxId: string;
  status: SyncStatus;
  attempts: number;
  /** Epoch ms; no se envía antes (backoff exponencial). */
  nextRetryAt: number;
  lastError: string | null;
  createdAt: number;
};

export type SyncQueueItem =
  | (SyncQueueBase & { entity: "customer"; payload: CustomerPayload })
  | (SyncQueueBase & { entity: "order"; payload: OrderPayload })
  | (SyncQueueBase & { entity: "ledger"; payload: LedgerPayload })
  | (SyncQueueBase & { entity: "ledger_status"; payload: PaymentUpdatePayload });

export class OfflineDB extends Dexie {
  customers!: EntityTable<LocalCustomer, "id">;
  ledger_entries!: EntityTable<LocalLedgerEntry, "id">;
  sync_queue!: EntityTable<SyncQueueItem, "seq">;
  products!: EntityTable<LocalProduct, "id">;
  orders!: EntityTable<LocalOrder, "id">;
  settings!: EntityTable<SettingRow, "key">;

  constructor(name = "hisabna-next-offline") {
    super(name);
    this.version(1).stores({
      customers: "id, phone, updatedAt",
      ledger_entries: "id, &clientTxId, customerId, [customerId+createdAt], syncStatus",
      sync_queue: "++seq, &clientTxId, status, nextAttemptAt",
    });
    this.version(2).stores({
      ledger_entries: "id, &clientTxId, customerId, [customerId+createdAt], syncStatus, orderId",
      products: "id, active, name",
      orders: "id, customerId, createdAt",
      settings: "key",
    });
    this.version(3).stores({
      orders: "id, customerId, createdAt, sourceId",
    });
    this.version(4)
      .stores({
        sync_queue: "++seq, &clientTxId, status, nextRetryAt, [entity+status], [entity+entityId]",
      })
      .upgrade(async (tx) => {
        // Cola antigua (solo ledger) -> cola unificada.
        await tx
          .table("sync_queue")
          .toCollection()
          .modify((item: Record<string, unknown>) => {
            const old = item.status;
            item.entity = "ledger";
            item.entityId = item.entryId;
            item.status = old === "needs_review" ? "conflict" : "pending";
            item.nextRetryAt = item.nextAttemptAt ?? 0;
            item.lastError = old === "needs_review" ? "needs_review" : null;
            delete item.entryId;
            delete item.nextAttemptAt;
          });
        // Datos locales previos al sync: encolar clientes y pedidos existentes.
        const ts = Date.now();
        const customers = (await tx.table("customers").toArray()) as LocalCustomer[];
        const orders = (await tx.table("orders").toArray()) as LocalOrder[];
        await tx.table("sync_queue").bulkAdd([...customers.map((c) => customerQueueItem(c, ts)), ...orders.map((o) => orderQueueItem(o, ts))]);
      });
    // v5 (antifraude): índice por referencia para el chequeo de duplicados. Las referencias
    // existentes se normalizan para que el índice las encuentre (status ausente = verified).
    this.version(5)
      .stores({
        ledger_entries: "id, &clientTxId, customerId, [customerId+createdAt], syncStatus, orderId, referenceCode",
      })
      .upgrade(async (tx) => {
        await tx
          .table("ledger_entries")
          .toCollection()
          .modify((e: LocalLedgerEntry) => {
            if (e.referenceCode === undefined) return;
            const ref = normalizePaymentRef(e.referenceCode);
            if (ref) e.referenceCode = ref;
            else delete e.referenceCode;
          });
      });
  }
}

let instance: OfflineDB | null = null;
/** Perezoso: nunca toca IndexedDB durante el render en servidor. */
export function getDb(): OfflineDB {
  return (instance ??= new OfflineDB());
}

/** Suscripción reactiva a una consulta de Dexie (vuelve a emitir al cambiar los datos). */
export function watch<T>(query: () => Promise<T> | T, onValue: (v: T) => void): () => void {
  const sub = liveQuery(query).subscribe({ next: onValue, error: () => {} });
  return () => sub.unsubscribe();
}
