import type { LocalCustomer, LocalLedgerEntry, LocalOrder, LocalProduct, OfflineDB, ProductPayload, SyncQueueItem } from "./db";

// Solo `import type` desde db.ts: db.ts importa estos constructores en su migración v4.

const productPayload = (p: LocalProduct, clientTxId: string): ProductPayload => ({
  client_tx_id: clientTxId,
  client_product_id: p.id,
  name: p.name,
  price_mru: p.price,
  stock_qty: p.stock,
  is_active: p.active,
  updated_at: new Date(p.updatedAt).toISOString(),
});

/** Instantánea del producto: cada cambio (alta, edición, archivado, stock) viaja entera e idempotente. */
export function productQueueItem(p: LocalProduct, ts: number): SyncQueueItem {
  const clientTxId = crypto.randomUUID();
  return {
    entity: "product",
    entityId: p.id,
    clientTxId,
    payload: productPayload(p, clientTxId),
    status: "pending",
    attempts: 0,
    nextRetryAt: 0,
    lastError: null,
    createdAt: ts,
  };
}

/**
 * Encola un movimiento de stock (delta con signo). NO se fusiona con otros: cada uno lleva su client_tx_id y el
 * servidor lo aplica una sola vez (reenviar es seguro; modificar un delta ya enviado no lo sería).
 * Debe llamarse dentro de la misma transacción rw que cambió el stock local.
 */
export async function enqueueStockDelta(db: OfflineDB, productId: string, delta: number, ts: number): Promise<void> {
  if (delta === 0) return;
  const clientTxId = crypto.randomUUID();
  await db.sync_queue.add({
    entity: "stock",
    entityId: productId,
    clientTxId,
    payload: { client_tx_id: clientTxId, client_product_id: productId, delta, created_at: new Date(ts).toISOString() },
    status: "pending",
    attempts: 0,
    nextRetryAt: 0,
    lastError: null,
    createdAt: ts,
  });
}

/**
 * Encola el estado ACTUAL del producto. Si ya hay una operación suya sin enviar (pendiente o en conflicto) se
 * actualiza esa en vez de apilar otra: editar o vender diez veces seguidas deja una sola subida, con lo último.
 * Debe llamarse dentro de la misma transacción rw que modificó el producto.
 */
export async function enqueueProductById(db: OfflineDB, id: string, ts: number): Promise<void> {
  const p = await db.products.get(id);
  if (!p) return;
  const open = await db.sync_queue
    .where("[entity+entityId]")
    .equals(["product", id])
    .filter((i) => i.status === "pending" || i.status === "conflict")
    .first();
  if (open) {
    await db.sync_queue.update(open.seq!, { payload: productPayload(p, open.clientTxId), status: "pending", attempts: 0, nextRetryAt: 0, lastError: null } as never);
    return;
  }
  await db.sync_queue.add(productQueueItem(p, ts));
}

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
