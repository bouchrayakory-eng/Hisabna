import { beforeEach, describe, expect, it } from "vitest";
import { OfflineDB } from "./db";
import { createOrder, importOrder, OrderError } from "./orders";

let db: OfflineDB;
let n = 0;

beforeEach(async () => {
  db = new OfflineDB(`create-order-test-${n++}`);
  await db.open();
  await db.products.bulkAdd([
    { id: "p1", name: "Arroz", price: 600, stock: 10, active: true, updatedAt: 0 },
    { id: "p2", name: "Té", price: 400, stock: null, active: true, updatedAt: 0 },
    { id: "p3", name: "Viejo", price: 100, stock: null, active: false, updatedAt: 0 },
  ]);
  await db.customers.add({ id: "c1", name: "Ana", phone: "22244010203", balance: 0, updatedAt: 0 });
});

const code = async (p: Promise<unknown>) => {
  try {
    await p;
  } catch (e) {
    if (e instanceof OrderError) return e.code;
    throw e;
  }
  return "ok";
};

describe("createOrder (pedido de mostrador)", () => {
  it("usa nombre y precio del catálogo, descuenta stock y encola el pedido", async () => {
    const o = await createOrder({ customerId: "c1", lines: [{ productId: "p1", qty: 2 }, { productId: "p2", qty: 1 }] }, db, () => 5);
    expect(o).toMatchObject({ customerId: "c1", buyerName: "Ana", buyerPhone: "22244010203", total: 1600, paid: 0, createdAt: 5 });
    expect(o.lines).toEqual([
      { productId: "p1", name: "Arroz", price: 600, qty: 2 },
      { productId: "p2", name: "Té", price: 400, qty: 1 },
    ]);
    expect((await db.products.get("p1"))?.stock).toBe(8);
    expect(await db.sync_queue.where("entity").equals("order").count()).toBe(1);
    expect(o.sourceId).toBeUndefined();
  });

  it("rechaza vacío, cantidades inválidas, productos archivados o inexistentes y clientes desconocidos", async () => {
    expect(await code(createOrder({ customerId: "c1", lines: [] }, db))).toBe("empty");
    expect(await code(createOrder({ customerId: "c1", lines: [{ productId: "p1", qty: 0 }] }, db))).toBe("empty");
    expect(await code(createOrder({ customerId: "c1", lines: [{ productId: "p3", qty: 1 }] }, db))).toBe("empty");
    expect(await code(createOrder({ customerId: "c1", lines: [{ productId: "zz", qty: 1 }] }, db))).toBe("empty");
    expect(await code(createOrder({ customerId: "nope", lines: [{ productId: "p1", qty: 1 }] }, db))).toBe("customer_required");
    expect((await db.products.get("p1"))?.stock).toBe(10); // nada descontado: la transacción revierte
    expect(await db.orders.count()).toBe(0);
  });
});

describe("importOrder: marca de ajuste de precio", () => {
  it("guarda priceAdjusted solo cuando se indica", async () => {
    const base = { buyerName: "Mohamed", buyerPhone: "44010203", lines: [{ productId: "p1", name: "Arroz", price: 600, qty: 1 }] };
    expect((await importOrder({ ...base, priceAdjusted: true }, db)).priceAdjusted).toBe(true);
    expect((await importOrder(base, db)).priceAdjusted).toBeUndefined();
  });
});
