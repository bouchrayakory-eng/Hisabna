import type { LocalCustomer, LocalLedgerEntry, LocalOrder, OfflineDB, SyncQueueItem } from "./db";

// Solo `import type` desde db.ts: db.ts importa estos constructores en su migración v4.

export function customerQueueItem(c: LocalCustomer, ts: number): SyncQueueItem {
  return {
    entity: "customer",
    entityId: c.id,
    // El id local es el client_customer_id: una sola operación por cliente.
    clientTxId: c.id,
    payload: {
      client_tx_id: c.id,
      client_customer_id: c.id,
      name: c.name,
      phone: c.phone,
      ...(c.notes ? { notes: c.notes } : {}),
      created_at: new Date(c.updatedAt).toISOString(),
    },
    status: "pending",
    attempts: 0,
    nextRetryAt: 0,
    lastError: null,
    createdAt: ts,
  };
}

/** Instantánea del pedido: cada cambio (alta, cierre) es una operación nueva e idempotente en el servidor. */
export function orderQueueItem(o: LocalOrder, ts: number): SyncQueueItem {
  const clientTxId = crypto.randomUUID();
  return {
    entity: "order",
    entityId: o.id,
    clientTxId,
    payload: {
      client_tx_id: clientTxId,
      client_order_id: o.id,
      customer_id: o.customerId,
      status: o.closedAt !== undefined ? "completed" : "pending",
      total_mru: o.total,
      paid_mru: o.paid,
      settlement: o.settlement ?? null,
      payment_method: o.method ?? null,
      items: o.lines,
      buyer_name: o.buyerName,
      buyer_phone: o.buyerPhone,
      source_id: o.sourceId ?? null,
      created_at: new Date(o.createdAt).toISOString(),
      closed_at: o.closedAt !== undefined ? new Date(o.closedAt).toISOString() : null,
    },
    status: "pending",
    attempts: 0,
    nextRetryAt: 0,
    lastError: null,
    createdAt: ts,
  };
}

/** Confirmación / rechazo / corrección de referencia de un abono: estado completo, idempotente en el servidor. */
export function paymentUpdateQueueItem(e: LocalLedgerEntry, ts: number): SyncQueueItem {
  const clientTxId = crypto.randomUUID();
  return {
    entity: "ledger_status",
    entityId: e.id,
    clientTxId,
    payload: {
      client_tx_id: clientTxId,
      ledger_client_tx_id: e.clientTxId,
      status: e.status ?? "verified",
      reference_code: e.referenceCode ?? null,
      verified_at: e.verifiedAt !== undefined ? new Date(e.verifiedAt).toISOString() : null,
    },
    status: "pending",
    attempts: 0,
    nextRetryAt: 0,
    lastError: null,
    createdAt: ts,
  };
}

export async function enqueueCustomer(db: OfflineDB, c: LocalCustomer, ts: number): Promise<void> {
  await db.sync_queue.add(customerQueueItem(c, ts));
}

export async function enqueueOrder(db: OfflineDB, o: LocalOrder, ts: number): Promise<void> {
  await db.sync_queue.add(orderQueueItem(o, ts));
}
