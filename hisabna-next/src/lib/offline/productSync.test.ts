import { beforeEach, describe, expect, it } from "vitest";
import { archiveProduct, restoreProduct, saveProduct } from "./catalog";
import { OfflineDB } from "./db";
import { createOrder } from "./orders";
import { mergeRemote, type RemoteData, type RemoteProduct } from "./pull";
import { createSyncEngine, type ItemResult, type SyncTransport } from "./sync";
import { SYNC_OWNER_KEY } from "../supabase/activeStore";

let db: OfflineDB;
let n = 0;
const T = 1_000_000;

beforeEach(async () => {
  db = new OfflineDB(`product-sync-test-${n++}`);
  await db.open();
  await db.settings.put({ key: SYNC_OWNER_KEY, value: "S1" });
});

const queue = () => db.sync_queue.where("entity").equals("product").toArray();
const rp = (o: Partial<RemoteProduct> = {}): RemoteProduct => ({
  id: "srv-1",
  client_product_id: "p-1",
  name: "Arroz",
  price_mru: "600.00",
  stock_qty: "5.000",
  track_stock: true,
  is_active: true,
  client_updated_at: new Date(T).toISOString(),
  ...o,
});
const data = (products: RemoteProduct[]): RemoteData => ({ storeId: "S1", products, customers: [], orders: [], ledger: [] });

describe("encolado de productos", () => {
  it("crear, editar y archivar dejan UNA sola operación pendiente con lo último", async () => {
    const p = await saveProduct({ name: "Arroz", price: 600, stock: 5 }, 10, db);
    expect(await queue()).toHaveLength(1);
    await saveProduct({ id: p.id, name: "Arroz fino", price: 650, stock: 4 }, 20, db);
    await archiveProduct(p.id, 30, db);
    const q = await queue();
    expect(q).toHaveLength(1);
    expect(q[0].payload).toMatchObject({ client_product_id: p.id, name: "Arroz fino", price_mru: 650, stock_qty: 4, is_active: false });
    await restoreProduct(p.id, 40, db);
    expect((await queue())[0].payload).toMatchObject({ is_active: true });
  });

  it("producto sin control de stock viaja con stock_qty null", async () => {
    await saveProduct({ name: "Té", price: 400, stock: null }, 10, db);
    expect((await queue())[0].payload).toMatchObject({ stock_qty: null });
  });

  it("vender descuenta stock y encola un DELTA (no una instantánea)", async () => {
    const p = await saveProduct({ name: "Arroz", price: 600, stock: 5 }, 10, db);
    await db.sync_queue.clear();
    await db.customers.add({ id: "c1", name: "Ana", phone: "22244010203", balance: 0, updatedAt: 0 });
    await createOrder({ customerId: "c1", lines: [{ productId: p.id, qty: 2 }] }, db, () => 50);
    expect(await queue()).toHaveLength(0);
    const moves = await db.sync_queue.where("entity").equals("stock").toArray();
    expect(moves).toHaveLength(1);
    expect(moves[0].payload).toMatchObject({ client_product_id: p.id, delta: -2 });
    expect((await db.products.get(p.id))?.updatedAt).toBe(10); // la venta no cuenta como edición del catálogo
  });

  it("la migración v7 encola los productos que ya existían", async () => {
    const name = `product-sync-upgrade-${n++}`;
    const { default: Dexie } = await import("dexie");
    const old = new Dexie(name);
    old.version(6).stores({
      products: "id, active, name, updatedAt",
      sync_queue: "++seq, &clientTxId, status, nextRetryAt, [entity+status], [entity+entityId]",
    });
    await old.open();
    await old.table("products").add({ id: "x1", name: "Viejo", price: 100, stock: null, active: true, updatedAt: 5 });
    old.close();
    const upgraded = new OfflineDB(name);
    await upgraded.open();
    const q = await upgraded.sync_queue.where("entity").equals("product").toArray();
    expect(q.map((i) => i.entityId)).toEqual(["x1"]);
  });
});

describe("subida de productos", () => {
  it("el motor la envía y guarda el serverId", async () => {
    const p = await saveProduct({ name: "Arroz", price: 600, stock: 5 }, 10, db);
    const sent: string[] = [];
    const ok = (id: string, s: string): ItemResult => ({ clientTxId: id, status: "inserted", serverId: s });
    const transport = {
      stock: async () => [],
      products: async (b) => (sent.push(...b.map((x) => x.client_product_id)), b.map((x) => ok(x.client_tx_id, "srv-9"))),
      customers: async () => [],
      orders: async () => [],
      ledger: async () => [],
      paymentUpdates: async () => [],
    } satisfies SyncTransport;
    const rep = await createSyncEngine({ transport, db, now: () => T }).syncNow();
    expect(rep.product.synced).toBe(1);
    expect(sent).toEqual([p.id]);
    expect((await db.products.get(p.id))?.serverId).toBe("srv-9");
  });

  it("un fallo del servidor deja el error exacto en la cola para mostrarlo", async () => {
    await saveProduct({ name: "Arroz", price: 600, stock: 5 }, 10, db);
    const transport = {
      stock: async () => [],
      products: async () => {
        throw new Error("sync_products_batch: function not found [PGRST202]");
      },
      customers: async () => [],
      orders: async () => [],
      ledger: async () => [],
      paymentUpdates: async () => [],
    } satisfies SyncTransport;
    await createSyncEngine({ transport, db, now: () => T }).syncNow();
    expect((await queue())[0]).toMatchObject({ status: "pending", lastError: "sync_products_batch: function not found [PGRST202]" });
  });
});

describe("descarga de productos (mergeRemote)", () => {
  it("incorpora productos de otro dispositivo (precio redondeado, stock, serverId)", async () => {
    expect((await mergeRemote(db, data([rp()]), () => T)).products).toBe(1);
    expect(await db.products.get("p-1")).toMatchObject({ name: "Arroz", price: 600, stock: 5, active: true, serverId: "srv-1" });
    expect((await mergeRemote(db, data([rp()]), () => T)).products).toBe(0); // idempotente
    expect(await db.products.count()).toBe(1);
  });

  it("sin control de stock => stock null; inactivo => archivado", async () => {
    await mergeRemote(db, data([rp({ track_stock: false, is_active: false })]), () => T);
    expect(await db.products.get("p-1")).toMatchObject({ stock: null, active: false });
  });

  it("gana la edición más reciente: remota nueva pisa, remota vieja no", async () => {
    await db.products.add({ id: "p-1", name: "Arroz", price: 600, stock: 5, active: true, updatedAt: 2000 });
    await mergeRemote(db, data([rp({ price_mru: "900", client_updated_at: new Date(1000).toISOString() })]), () => T);
    expect((await db.products.get("p-1"))?.price).toBe(600);
    expect((await db.products.get("p-1"))?.serverId).toBe("srv-1"); // enlaza aunque no pise
    await mergeRemote(db, data([rp({ price_mru: "900", client_updated_at: new Date(3000).toISOString() })]), () => T);
    expect(await db.products.get("p-1")).toMatchObject({ price: 900, updatedAt: 3000 });
  });

  it("no pisa un producto con cambios sin subir", async () => {
    const p = await saveProduct({ name: "Local", price: 100, stock: 1 }, 10, db);
    await mergeRemote(db, data([rp({ client_product_id: p.id, name: "Remoto", client_updated_at: new Date(T).toISOString() })]), () => T);
    expect((await db.products.get(p.id))?.name).toBe("Local");
  });

  it("no mezcla tiendas", async () => {
    const r = await mergeRemote(db, { ...data([rp()]), storeId: "OTRA" }, () => T);
    expect(r.skipped).toBe(true);
    expect(await db.products.count()).toBe(0);
  });
});

describe("stock por deltas", () => {
  const moves = () => db.sync_queue.where("entity").equals("stock").toArray();

  it("cada venta es su propio delta con su client_tx_id (no se fusionan)", async () => {
    const p = await saveProduct({ name: "Arroz", price: 600, stock: 10 }, 10, db);
    await db.customers.add({ id: "c1", name: "Ana", phone: "22244010203", balance: 0, updatedAt: 0 });
    await createOrder({ customerId: "c1", lines: [{ productId: p.id, qty: 2 }] }, db, () => 20);
    await createOrder({ customerId: "c1", lines: [{ productId: p.id, qty: 3 }] }, db, () => 30);
    const m = await moves();
    expect(m.map((x) => (x.payload as { delta: number }).delta)).toEqual([-2, -3]);
    expect(new Set(m.map((x) => x.clientTxId)).size).toBe(2);
  });

  it("el ajuste manual de stock entre dos valores con control viaja como delta", async () => {
    const p = await saveProduct({ name: "Arroz", price: 600, stock: 5 }, 10, db);
    await saveProduct({ id: p.id, name: "Arroz", price: 600, stock: 8 }, 20, db);
    expect((await moves()).map((x) => (x.payload as { delta: number }).delta)).toEqual([3]);
  });

  it("el motor envía el producto antes que sus deltas", async () => {
    const p = await saveProduct({ name: "Arroz", price: 600, stock: 5 }, 10, db);
    await db.customers.add({ id: "c1", name: "Ana", phone: "22244010203", balance: 0, updatedAt: 0 });
    await createOrder({ customerId: "c1", lines: [{ productId: p.id, qty: 2 }] }, db, () => 20);
    const calls: string[] = [];
    const transport = {
      products: async (b) => (calls.push("product"), b.map((x) => ({ clientTxId: x.client_tx_id, status: "inserted" as const, serverId: "srv-p" }))),
      stock: async (b) => (calls.push("stock"), b.map((x) => ({ clientTxId: x.client_tx_id, status: "updated" as const }))),
      customers: async () => [],
      orders: async () => [],
      ledger: async () => [],
      paymentUpdates: async () => [],
    } satisfies SyncTransport;
    const rep = await createSyncEngine({ transport, db, now: () => T }).syncNow();
    expect(calls).toEqual(["product", "stock"]);
    expect(rep.stock.synced).toBe(1);
  });

  it("mergeRemote: stock remoto + deltas propios sin subir (la venta local no se pierde)", async () => {
    await db.products.add({ id: "p-1", name: "Arroz", price: 600, stock: 7, active: true, updatedAt: T, serverId: "srv-1" });
    // 3 vendidas aquí sin subir; el servidor (otro dispositivo vendió 2) dice 8 -> 8 - 3 = 5
    await db.sync_queue.add({ entity: "stock", entityId: "p-1", clientTxId: "m1", payload: { client_tx_id: "m1", client_product_id: "p-1", delta: -3, created_at: "x" }, status: "pending", attempts: 0, nextRetryAt: 0, lastError: null, createdAt: 0 });
    await mergeRemote(db, data([rp({ stock_qty: "8.000" })]), () => T);
    expect((await db.products.get("p-1"))?.stock).toBe(5);
  });

  it("mergeRemote: sin deltas pendientes el stock es el del servidor, aunque el nombre local sea más nuevo", async () => {
    await db.products.add({ id: "p-1", name: "Local", price: 600, stock: 7, active: true, updatedAt: T + 5000, serverId: "srv-1" });
    await mergeRemote(db, data([rp({ stock_qty: "4" })]), () => T);
    expect(await db.products.get("p-1")).toMatchObject({ stock: 4, name: "Local" });
  });
});

