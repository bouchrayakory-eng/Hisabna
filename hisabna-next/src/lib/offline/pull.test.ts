import { beforeEach, describe, expect, it } from "vitest";
import { SYNC_OWNER_KEY } from "../supabase/activeStore";
import { OfflineDB } from "./db";
import { mergeRemote, type RemoteCustomer, type RemoteData, type RemoteLedger, type RemoteOrder } from "./pull";

let db: OfflineDB;
let n = 0;
const T = 1_000;

beforeEach(async () => {
  db = new OfflineDB(`pull-test-${n++}`);
  await db.open();
  await db.settings.put({ key: SYNC_OWNER_KEY, value: "S1" });
});

const cust = (o: Partial<RemoteCustomer> & { id: string }): RemoteCustomer => ({ client_customer_id: null, name: "Ana", phone: "22244010203", notes: null, ...o });
const ord = (o: Partial<RemoteOrder> & { id: string }): RemoteOrder => ({
  client_order_id: null,
  customer_id: null,
  status: "pending",
  total_mru: "1600.00",
  paid_mru: "0.00",
  settlement: null,
  payment_method: null,
  items_json: [{ productId: "p1", name: "Arroz", price: 600, qty: 2 }],
  buyer_name: "Ana",
  buyer_phone: "22244010203",
  source_id: null,
  closed_at: null,
  created_at: "2026-12-27T10:00:00Z",
  ...o,
});
const led = (o: Partial<RemoteLedger> & { id: string; customer_id: string; client_tx_id: string }): RemoteLedger => ({
  order_id: null,
  entry_type: "debt",
  amount_mru: "1000.00",
  payment_method: null,
  reference_code: null,
  note: null,
  created_at: "2026-12-27T10:00:00Z",
  status: "verified",
  verified_at: null,
  verified_by: null,
  ...o,
});
const data = (d: Partial<RemoteData> = {}): RemoteData => ({ storeId: "S1", products: [], customers: [], orders: [], ledger: [], ...d });
const run = (d: RemoteData) => mergeRemote(db, d, () => T);

describe("mergeRemote: clientes creados en otro dispositivo", () => {
  it("los incorpora con el id de origen y serverId, y es idempotente", async () => {
    const d = data({ customers: [cust({ id: "srv-1", client_customer_id: "cc-1", name: "Mariem", phone: "22236112233" })] });
    expect((await run(d)).customers).toBe(1);
    expect(await db.customers.get("cc-1")).toMatchObject({ id: "cc-1", name: "Mariem", phone: "22236112233", balance: 0, serverId: "srv-1" });
    expect((await run(d)).customers).toBe(0);
    expect(await db.customers.count()).toBe(1);
  });

  it("enlaza (sin duplicar) al cliente propio que ya está en el servidor", async () => {
    await db.customers.add({ id: "mine", name: "Ana", phone: "22244010203", balance: 0, updatedAt: 0 });
    await run(data({ customers: [cust({ id: "srv-9", client_customer_id: "mine" })] }));
    expect(await db.customers.count()).toBe(1);
    expect((await db.customers.get("mine"))?.serverId).toBe("srv-9");
  });

  it("sin client_customer_id (filas antiguas) crea un id local nuevo", async () => {
    await run(data({ customers: [cust({ id: "srv-2", client_customer_id: null })] }));
    const [c] = await db.customers.toArray();
    expect(c?.serverId).toBe("srv-2");
    expect(c?.id).not.toBe("srv-2");
  });
});

describe("mergeRemote: nunca mezcla tiendas", () => {
  it("si la tienda no es la dueña de lo local, no escribe nada", async () => {
    const r = await run(data({ storeId: "OTRA", customers: [cust({ id: "x", client_customer_id: "c" })] }));
    expect(r.skipped).toBe(true);
    expect(await db.customers.count()).toBe(0);
  });

  it("sin dueña local asignada tampoco escribe", async () => {
    await db.settings.delete(SYNC_OWNER_KEY);
    expect((await run(data({ customers: [cust({ id: "x" })] }))).skipped).toBe(true);
    expect(await db.customers.count()).toBe(0);
  });
});

describe("mergeRemote: saldos y estados", () => {
  it("recalcula el saldo: deuda − abonos verificados; un abono pendiente no descuenta", async () => {
    await run(
      data({
        customers: [cust({ id: "srv-1", client_customer_id: "c1" })],
        ledger: [
          led({ id: "l1", customer_id: "srv-1", client_tx_id: "t1", entry_type: "debt", amount_mru: "1000.00" }),
          led({ id: "l2", customer_id: "srv-1", client_tx_id: "t2", entry_type: "payment", amount_mru: "300.00", payment_method: "bankily", reference_code: "ab 12", status: "verified", verified_at: "2026-12-27T11:00:00Z" }),
          led({ id: "l3", customer_id: "srv-1", client_tx_id: "t3", entry_type: "payment", amount_mru: "200.00", payment_method: "bankily", reference_code: "cd34", status: "pending_verification" }),
        ],
      }),
    );
    expect((await db.customers.get("c1"))?.balance).toBe(700);
    expect(await db.ledger_entries.where("clientTxId").equals("t2").first()).toMatchObject({ referenceCode: "AB12", status: "verified", syncStatus: "synced", method: "bankily" });
  });

  it("aplica la verificación hecha en otro dispositivo a un abono ya sincronizado", async () => {
    const base = data({
      customers: [cust({ id: "srv-1", client_customer_id: "c1" })],
      ledger: [
        led({ id: "l1", customer_id: "srv-1", client_tx_id: "t1", amount_mru: "1000.00" }),
        led({ id: "l3", customer_id: "srv-1", client_tx_id: "t3", entry_type: "payment", amount_mru: "200.00", payment_method: "bankily", reference_code: "CD34", status: "pending_verification" }),
      ],
    });
    await run(base);
    expect((await db.customers.get("c1"))?.balance).toBe(1000);
    base.ledger[1] = { ...base.ledger[1]!, status: "verified", verified_at: "2026-12-27T12:00:00Z" };
    await run(base);
    expect((await db.customers.get("c1"))?.balance).toBe(800);
  });

  it("no pisa un cambio de estado propio que aún está en la cola", async () => {
    const d = data({
      customers: [cust({ id: "srv-1", client_customer_id: "c1" })],
      ledger: [led({ id: "l3", customer_id: "srv-1", client_tx_id: "t3", entry_type: "payment", amount_mru: "200.00", payment_method: "bankily", reference_code: "CD34", status: "pending_verification" })],
    });
    await run(d);
    const entry = (await db.ledger_entries.where("clientTxId").equals("t3").first())!;
    await db.sync_queue.add({
      entity: "ledger_status",
      entityId: entry.id,
      clientTxId: "q1",
      payload: { client_tx_id: "q1", ledger_client_tx_id: "t3", status: "rejected", reference_code: "CD34", verified_at: null },
      status: "pending",
      attempts: 0,
      nextRetryAt: 0,
      lastError: null,
      createdAt: 0,
    });
    await db.ledger_entries.update(entry.id, { status: "rejected" });
    d.ledger[0] = { ...d.ledger[0]!, status: "verified" };
    await run(d);
    expect((await db.ledger_entries.get(entry.id))?.status).toBe("rejected"); // manda lo local pendiente de subir
  });

  it("ignora asientos cuyo cliente no está (sin romper el resto)", async () => {
    const r = await run(data({ ledger: [led({ id: "l1", customer_id: "no-existe", client_tx_id: "t1" })] }));
    expect(r.unlinked).toBe(1);
    expect(await db.ledger_entries.count()).toBe(0);
  });
});

describe("mergeRemote: pedidos", () => {
  it("incorpora pedidos remotos enlazados al cliente local y cierra los abiertos localmente", async () => {
    await db.customers.add({ id: "c1", name: "Ana", phone: "22244010203", balance: 0, updatedAt: 0, serverId: "srv-1" });
    await db.orders.add({ id: "o-local", customerId: "c1", buyerName: "Ana", buyerPhone: "22244010203", lines: [], total: 1600, paid: 0, createdAt: 1 });
    await run(
      data({
        orders: [
          ord({ id: "so-1", client_order_id: "o-local", customer_id: "srv-1", status: "completed", paid_mru: "1600.00", settlement: "paid", payment_method: "cash", closed_at: "2026-12-27T11:00:00Z" }),
          ord({ id: "so-2", client_order_id: "o-remote", customer_id: "srv-1" }),
          ord({ id: "so-3", customer_id: "srv-1", status: "cancelled" }),
        ],
      }),
    );
    expect(await db.orders.get("o-local")).toMatchObject({ serverId: "so-1", paid: 1600, settlement: "paid", method: "cash" });
    expect((await db.orders.get("o-local"))?.closedAt).toBe(Date.parse("2026-12-27T11:00:00Z"));
    expect(await db.orders.get("o-remote")).toMatchObject({ customerId: "c1", total: 1600, serverId: "so-2", lines: [{ productId: "p1", name: "Arroz", price: 600, qty: 2 }] });
    expect(await db.orders.count()).toBe(2); // el cancelado no se incorpora
  });

  it("HSB1: un mensaje ya importado aquí no se duplica aunque el servidor tenga otra copia", async () => {
    await db.orders.add({ id: "o1", customerId: null, buyerName: "Ana", buyerPhone: "", lines: [], total: 100, paid: 0, createdAt: 1, sourceId: "MSG-1" });
    await run(data({ orders: [ord({ id: "so-x", client_order_id: "otro", source_id: "MSG-1" })] }));
    expect(await db.orders.count()).toBe(1);
  });

  it("no toca un pedido con cambios sin subir en la cola", async () => {
    await db.orders.add({ id: "o1", customerId: null, buyerName: "Ana", buyerPhone: "", lines: [], total: 100, paid: 0, createdAt: 1, serverId: "so-1" });
    await db.sync_queue.add({ entity: "order", entityId: "o1", clientTxId: "q", payload: {} as never, status: "pending", attempts: 0, nextRetryAt: 0, lastError: null, createdAt: 0 });
    await run(data({ orders: [ord({ id: "so-1", client_order_id: "o1", status: "completed", paid_mru: "100.00", settlement: "paid", closed_at: "2026-12-27T11:00:00Z" })] }));
    expect((await db.orders.get("o1"))?.closedAt).toBeUndefined();
  });
});
