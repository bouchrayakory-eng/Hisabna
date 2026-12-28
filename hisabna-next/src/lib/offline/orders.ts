import { getDb, type LocalCustomer, type LocalOrder, type OfflineDB, type OrderLine, type PayMethod, type Settlement } from "./db";
import { appendLedgerEntry, RecordLedgerError } from "./ledger";
import { enqueueCustomer, enqueueOrder, enqueueStockDelta } from "./syncQueue";
import { normalizePhone } from "../money";

export type OrderStatus = "pending" | "partial" | "paid";

/** Estado de cobro derivado: nada cobrado → pendiente; algo → parcial; todo → pagado. */
export function orderStatus(o: Pick<LocalOrder, "total" | "paid">): OrderStatus {
  if (o.paid >= o.total) return "paid";
  return o.paid > 0 ? "partial" : "pending";
}

export const orderTotal = (lines: readonly OrderLine[]): number => lines.reduce((s, l) => s + l.price * l.qty, 0);

export type OrderErrorCode =
  | "empty"
  | "buyer_required"
  | "order_not_found"
  | "already_closed"
  | "customer_required"
  | "invalid_partial"
  | "method_required"
  | "duplicate_payment_ref";

export class OrderError extends Error {
  constructor(readonly code: OrderErrorCode) {
    super(code);
    this.name = "OrderError";
  }
}

export type ImportOrderInput = {
  buyerName: string;
  buyerPhone: string;
  lines: OrderLine[];
  /** Si ya existe un pedido con este id se devuelve ese, sin tocar clientes ni stock. */
  sourceId?: string | undefined;
  /** Algún precio del mensaje difería del catálogo (se marca en el pedido para mostrarlo en la lista). */
  priceAdjusted?: boolean | undefined;
};

const validLine = (l: OrderLine) =>
  l.productId !== "" && Number.isSafeInteger(l.qty) && l.qty > 0 && Number.isSafeInteger(l.price) && l.price >= 0;

/**
 * Registra un pedido recibido por WhatsApp: crea (o reutiliza por teléfono) al cliente
 * y descuenta stock de los productos con control de stock. Un único commit local.
 */
export async function importOrder(
  input: ImportOrderInput,
  db: OfflineDB = getDb(),
  now: () => number = Date.now,
): Promise<LocalOrder> {
  const name = input.buyerName.trim();
  const phone = normalizePhone(input.buyerPhone);
  if (name === "" || phone === null) throw new OrderError("buyer_required");
  if (input.lines.length === 0 || !input.lines.every(validLine)) throw new OrderError("empty");
  const total = orderTotal(input.lines);
  if (total <= 0) throw new OrderError("empty");

  return db.transaction("rw", db.customers, db.orders, db.products, db.sync_queue, async () => {
    if (input.sourceId) {
      const existing = await db.orders.where("sourceId").equals(input.sourceId).first();
      if (existing) return existing; // mismo mensaje importado antes: idempotente
    }
    const ts = now();
    let customer: LocalCustomer | undefined = await db.customers.where("phone").equals(phone).first();
    if (!customer) {
      customer = { id: crypto.randomUUID(), name, phone, balance: 0, updatedAt: ts };
      await db.customers.add(customer);
      await enqueueCustomer(db, customer, ts); // el cliente viaja antes que el pedido
    }
    // El mensaje lo controla el comprador: si el producto existe en MI catálogo, mandan mi nombre y mi precio.
    const lines: OrderLine[] = [];
    for (const l of input.lines) {
      const p = await db.products.get(l.productId);
      if (p && p.stock !== null) {
        // La venta NO toca updatedAt (es la hora de la última edición del catálogo: gana-último-cambio de nombre/precio).
        const next = Math.max(0, p.stock - l.qty);
        await db.products.update(p.id, { stock: next });
        await enqueueStockDelta(db, p.id, next - p.stock, ts); // delta, no instantánea
      }
      lines.push(p ? { productId: p.id, name: p.name, price: p.price, qty: l.qty } : l);
    }
    const order: LocalOrder = {
      id: crypto.randomUUID(),
      customerId: customer.id,
      buyerName: name,
      buyerPhone: phone,
      lines,
      total: orderTotal(lines),
      paid: 0,
      createdAt: ts,
      ...(input.sourceId ? { sourceId: input.sourceId } : {}),
      ...(input.priceAdjusted ? { priceAdjusted: true } : {}),
    };
    await db.orders.add(order);
    await enqueueOrder(db, order, ts);
    return order;
  });
}

export type CreateOrderInput = {
  customerId: string;
  /** Solo productId y qty cuentan: nombre y precio salen SIEMPRE del catálogo local. */
  lines: { productId: string; qty: number }[];
};

/**
 * Pedido de mostrador: cliente existente + productos del catálogo activo. Descuenta stock (si lo hay)
 * y encola el pedido; un único commit local, igual que importOrder.
 */
export async function createOrder(input: CreateOrderInput, db: OfflineDB = getDb(), now: () => number = Date.now): Promise<LocalOrder> {
  if (input.lines.length === 0 || !input.lines.every((l) => Number.isSafeInteger(l.qty) && l.qty > 0)) throw new OrderError("empty");
  return db.transaction("rw", db.customers, db.orders, db.products, db.sync_queue, async () => {
    const customer = await db.customers.get(input.customerId);
    if (!customer) throw new OrderError("customer_required");
    const ts = now();
    const lines: OrderLine[] = [];
    for (const l of input.lines) {
      const p = await db.products.get(l.productId);
      if (!p || !p.active) throw new OrderError("empty");
      if (p.stock !== null) {
        const next = Math.max(0, p.stock - l.qty);
        await db.products.update(p.id, { stock: next });
        await enqueueStockDelta(db, p.id, next - p.stock, ts);
      }
      lines.push({ productId: p.id, name: p.name, price: p.price, qty: l.qty });
    }
    const total = orderTotal(lines);
    if (total <= 0) throw new OrderError("empty");
    const order: LocalOrder = {
      id: crypto.randomUUID(),
      customerId: customer.id,
      buyerName: customer.name,
      buyerPhone: customer.phone,
      lines,
      total,
      paid: 0,
      createdAt: ts,
    };
    await db.orders.add(order);
    await enqueueOrder(db, order, ts);
    return order;
  });
}

export type CloseOrderInput = {
  orderId: string;
  settlement: Settlement;
  /** Solo para "partial": importe cobrado ahora (0 < x < total). */
  partialPaid?: number | undefined;
  method?: PayMethod | undefined;
  reference?: string | undefined;
};

/**
 * Cierra un pedido, una sola vez y en una sola transacción:
 * - paid:    cobra todo; no toca el ledger.
 * - partial: deuda por el total + abono por lo cobrado (neto = resto), ambos con order_id.
 * - credit:  deuda por el total con order_id.
 */
export async function closeOrder(
  input: CloseOrderInput,
  db: OfflineDB = getDb(),
  now: () => number = Date.now,
): Promise<LocalOrder> {
  return db.transaction("rw", db.customers, db.ledger_entries, db.sync_queue, db.orders, async () => {
    const order = await db.orders.get(input.orderId);
    if (!order) throw new OrderError("order_not_found");
    if (order.closedAt !== undefined) throw new OrderError("already_closed");
    if (input.settlement !== "paid" && order.customerId === null) throw new OrderError("customer_required");

    let paid: number;
    if (input.settlement === "paid") paid = order.total;
    else if (input.settlement === "credit") paid = 0;
    else {
      const p = input.partialPaid ?? 0;
      if (!Number.isSafeInteger(p) || p <= 0 || p >= order.total) throw new OrderError("invalid_partial");
      paid = p;
    }
    if (paid > 0 && input.method === undefined) throw new OrderError("method_required");

    const ts = now();
    if (order.customerId !== null && input.settlement !== "paid") {
      // Deuda por el TOTAL y, si se cobró algo, un abono por lo cobrado: saldo neto = lo fiado.
      // (Asentar solo la deuda restante junto al abono dejaría al cliente con saldo a favor.)
      await appendLedgerEntry(db, { customerId: order.customerId, kind: "debt", amount: order.total, orderId: order.id }, ts);
      if (paid > 0) {
        // +1 ms: la deuda precede al abono en el historial.
        try {
          await appendLedgerEntry(
            db,
            { customerId: order.customerId, kind: "payment", amount: paid, method: input.method, orderId: order.id, referenceCode: input.reference },
            ts + 1,
          );
        } catch (e) {
          // Recibo ya registrado: se aborta TODO el cierre (la transacción revierte también la deuda).
          if (e instanceof RecordLedgerError && e.code === "duplicate_payment_ref") throw new OrderError("duplicate_payment_ref");
          throw e;
        }
      }
    }

    const closed: LocalOrder = {
      ...order,
      paid,
      settlement: input.settlement,
      closedAt: ts,
      ...(paid > 0 && input.method !== undefined ? { method: input.method } : {}),
    };
    await db.orders.put(closed);
    await enqueueOrder(db, closed, ts);
    return closed;
  });
}
