import { beforeEach, describe, expect, it } from "vitest";
import { OfflineDB } from "./db";
import { setPaymentStatus } from "./ledger";
import { closeOrder, importOrder, orderStatus, OrderError } from "./orders";

let db: OfflineDB;
let n = 0;

beforeEach(async () => {
  db = new OfflineDB(`test-${n++}`);
  await db.open();
  await db.products.bulkAdd([
    { id: "p1", name: "Arroz", price: 600, stock: 10, active: true, updatedAt: 0 },
    { id: "p2", name: "Azúcar", price: 400, stock: null, active: true, updatedAt: 0 },
  ]);
});

const buyer = { buyerName: "Mohamed", buyerPhone: "44 01 02 03" };
const lines = [
  { productId: "p1", name: "Arroz", price: 600, qty: 2 },
  { productId: "p2", name: "Azúcar", price: 400, qty: 1 },
]; // total 1600

describe("importOrder", () => {
  it("crea el cliente por teléfono, descuenta stock y reutiliza el cliente después", async () => {
    const a = await importOrder({ ...buyer, lines }, db);
    const b = await importOrder({ ...buyer, lines }, db);
    expect(a.total).toBe(1600);
    expect(a.customerId).toBe(b.customerId);
    expect(await db.customers.count()).toBe(1);
    expect((await db.customers.get(a.customerId!))?.phone).toBe("22244010203");
    expect((await db.products.get("p1"))?.stock).toBe(6);
    expect((await db.products.get("p2"))?.stock).toBeNull();
  });

  it("ignora el precio del mensaje si el producto existe en el catálogo", async () => {
    const o = await importOrder({ ...buyer, lines: [{ productId: "p1", name: "Gratis", price: 1, qty: 1 }] }, db);
    expect(o.lines[0]).toMatchObject({ name: "Arroz", price: 600 });
    expect(o.total).toBe(600);
  });

  it("rechaza pedidos vacíos o sin comprador válido", async () => {
    await expect(importOrder({ ...buyer, lines: [] }, db)).rejects.toMatchObject({ code: "empty" });
    await expect(importOrder({ buyerName: "", buyerPhone: "44010203", lines }, db)).rejects.toMatchObject({ code: "buyer_required" });
    await expect(importOrder({ buyerName: "X", buyerPhone: "12", lines }, db)).rejects.toMatchObject({ code: "buyer_required" });
  });

  it("importar dos veces el mismo mensaje (mismo sourceId) no duplica pedido ni stock", async () => {
    const a = await importOrder({ ...buyer, lines, sourceId: "order-0001" }, db);
    const b = await importOrder({ ...buyer, lines, sourceId: "order-0001" }, db);
    expect(b.id).toBe(a.id);
    expect(await db.orders.count()).toBe(1);
    expect((await db.products.get("p1"))?.stock).toBe(8); // 10 − 2, descontado una sola vez
  });

  it("sourceId distinto crea otro pedido", async () => {
    await importOrder({ ...buyer, lines, sourceId: "order-0001" }, db);
    await importOrder({ ...buyer, lines, sourceId: "order-0002" }, db);
    expect(await db.orders.count()).toBe(2);
  });
});

describe("closeOrder", () => {
  it("pagado: cobra todo y no toca el ledger", async () => {
    const o = await importOrder({ ...buyer, lines }, db);
    const closed = await closeOrder({ orderId: o.id, settlement: "paid", method: "cash" }, db);
    expect(orderStatus(closed)).toBe("paid");
    expect(await db.ledger_entries.count()).toBe(0);
    expect((await db.customers.get(o.customerId!))?.balance).toBe(0);
  });

  it("parcial: deuda total + abono, ambos con order_id y saldo neto = lo fiado", async () => {
    const o = await importOrder({ ...buyer, lines }, db);
    const closed = await closeOrder({ orderId: o.id, settlement: "partial", partialPaid: 1000, method: "bankily", reference: "TX9" }, db);
    expect(orderStatus(closed)).toBe("partial");
    const entries = (await db.ledger_entries.toArray()).sort((a, b) => a.createdAt - b.createdAt);
    expect(entries.map((e) => [e.kind, e.amount, e.orderId])).toEqual([
      ["debt", 1600, o.id],
      ["payment", 1000, o.id],
    ]);
    // Bankily nace pendiente de verificar: NO descuenta hasta que el tendero lo confirme.
    expect(entries[1]).toMatchObject({ method: "bankily", referenceCode: "TX9", status: "pending_verification" });
    expect((await db.customers.get(o.customerId!))?.balance).toBe(1600);
    await setPaymentStatus(entries[1]!.id, "verified", {}, db);
    expect((await db.customers.get(o.customerId!))?.balance).toBe(600);
    const ledgerQ = (await db.sync_queue.toArray()).filter((q) => q.entity === "ledger");
    expect(ledgerQ.map((q) => q.payload.order_id)).toEqual([o.id, o.id]);
  });

  it("fiado: una deuda por el total vinculada al pedido; sigue Pendiente", async () => {
    const o = await importOrder({ ...buyer, lines }, db);
    const closed = await closeOrder({ orderId: o.id, settlement: "credit" }, db);
    expect(orderStatus(closed)).toBe("pending");
    expect(closed.settlement).toBe("credit");
    const entries = await db.ledger_entries.toArray();
    expect(entries).toHaveLength(1);
    expect(entries[0]).toMatchObject({ kind: "debt", amount: 1600, orderId: o.id });
    expect((await db.customers.get(o.customerId!))?.balance).toBe(1600);
  });

  it("no se puede cerrar dos veces (sin asientos duplicados)", async () => {
    const o = await importOrder({ ...buyer, lines }, db);
    await closeOrder({ orderId: o.id, settlement: "credit" }, db);
    await expect(closeOrder({ orderId: o.id, settlement: "credit" }, db)).rejects.toMatchObject({ code: "already_closed" });
    expect(await db.ledger_entries.count()).toBe(1);
  });

  it("valida importes y método; si falla, no persiste nada", async () => {
    const o = await importOrder({ ...buyer, lines }, db);
    for (const partialPaid of [0, 1600, 2000, 10.5]) {
      await expect(closeOrder({ orderId: o.id, settlement: "partial", partialPaid, method: "cash" }, db)).rejects.toMatchObject({ code: "invalid_partial" });
    }
    await expect(closeOrder({ orderId: o.id, settlement: "partial", partialPaid: 500 }, db)).rejects.toBeInstanceOf(OrderError);
    await expect(closeOrder({ orderId: o.id, settlement: "paid" }, db)).rejects.toMatchObject({ code: "method_required" });
    expect(await db.ledger_entries.count()).toBe(0);
    expect((await db.orders.get(o.id))?.closedAt).toBeUndefined();
  });
});
