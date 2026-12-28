import Dexie from "dexie";
import { beforeEach, describe, expect, it } from "vitest";
import { OfflineDB, type LedgerPayload, type PaymentUpdatePayload, type SyncEntity } from "./db";
import { appendLedgerEntry, setPaymentStatus } from "./ledger";
import { importOrder, closeOrder } from "./orders";
import { backoffDelay, createSyncEngine, requeueConflicts, type ItemResult, type SyncTransport } from "./sync";
import { createSupabaseTransport, type RpcError } from "./syncTransport";

/** Servidor simulado e idempotente (misma semántica que los RPC de supabase/sync_customers_orders.sql). */
class FakeServer {
  customers = new Map<string, string>(); // client_customer_id -> server id
  orders = new Map<string, string>(); // client_order_id -> server id
  ledger = new Map<string, LedgerPayload>(); // client_tx_id -> payload recibido
  /** Índice único parcial simulado: referencia -> client_tx_id que la ocupa. */
  refs = new Map<string, string>();
  updates: PaymentUpdatePayload[] = [];
  calls: (SyncEntity)[] = [];
  /** Errores transitorios a lanzar en la próxima llamada de cada entidad. */
  failNext: Partial<Record<SyncEntity, Error>> = {};
  /** Si true, el servidor APLICA el lote y aun así la respuesta se pierde (timeout). */
  applyThenFail = false;
  /** Rechazos definitivos por client_tx_id / client_customer_id. */
  reject = new Map<string, string>();
  private n = 0;

  private maybeFail(kind: SyncEntity, apply: () => ItemResult[]): ItemResult[] {
    this.calls.push(kind);
    const err = this.failNext[kind];
    if (err && !this.applyThenFail) {
      delete this.failNext[kind];
      throw err;
    }
    const out = apply();
    if (err) {
      delete this.failNext[kind];
      throw err;
    }
    return out;
  }

  products = new Map<string, string>();
  stockApplied = new Map<string, number>(); // client_tx_id -> delta (idempotente)
  transport: SyncTransport = {
    stock: async (batch) =>
      this.maybeFail("stock", () =>
        batch.map((m) => {
          const dup = this.stockApplied.has(m.client_tx_id);
          this.stockApplied.set(m.client_tx_id, m.delta);
          return { clientTxId: m.client_tx_id, status: dup ? "duplicate" : "updated" } as const;
        }),
      ),
    products: async (batch) =>
      this.maybeFail("product", () =>
        batch.map((p) => {
          const known = this.products.get(p.client_product_id);
          const id = known ?? `srv-p-${++this.n}`;
          this.products.set(p.client_product_id, id);
          return { clientTxId: p.client_tx_id, status: known ? "updated" : "inserted", serverId: id } as const;
        }),
      ),
    customers: async (batch) =>
      this.maybeFail("customer", () =>
        batch.map((c) => {
          const why = this.reject.get(c.client_customer_id);
          if (why) return { clientTxId: c.client_tx_id, status: "rejected", reason: why };
          const known = this.customers.get(c.client_customer_id);
          if (known) return { clientTxId: c.client_tx_id, status: "duplicate", serverId: known };
          const id = `srv-c-${++this.n}`;
          this.customers.set(c.client_customer_id, id);
          return { clientTxId: c.client_tx_id, status: "inserted", serverId: id };
        }),
      ),
    orders: async (batch) =>
      this.maybeFail("order", () =>
        batch.map((o) => {
          if (o.customer_id !== null && ![...this.customers.values()].includes(o.customer_id))
            return { clientTxId: o.client_tx_id, status: "rejected", reason: "customer_not_found" };
          const known = this.orders.get(o.client_order_id);
          const id = known ?? `srv-o-${++this.n}`;
          this.orders.set(o.client_order_id, id);
          return { clientTxId: o.client_tx_id, status: known ? "updated" : "inserted", serverId: id };
        }),
      ),
    ledger: async (batch) =>
      this.maybeFail("ledger", () =>
        batch.map((e) => {
          const why = this.reject.get(e.client_tx_id);
          if (why) return { clientTxId: e.client_tx_id, status: "rejected", reason: why };
          if (![...this.customers.values()].includes(e.customer_id))
            return { clientTxId: e.client_tx_id, status: "rejected", reason: "customer_not_found" };
          if (e.order_id !== null && ![...this.orders.values()].includes(e.order_id))
            return { clientTxId: e.client_tx_id, status: "rejected", reason: "order_not_found" };
          if (this.ledger.has(e.client_tx_id)) return { clientTxId: e.client_tx_id, status: "duplicate" };
          if (e.reference_code && e.status !== "rejected") {
            const owner = this.refs.get(e.reference_code);
            if (owner && owner !== e.client_tx_id) return { clientTxId: e.client_tx_id, status: "rejected", reason: "duplicate_payment_ref" };
            this.refs.set(e.reference_code, e.client_tx_id);
          }
          this.ledger.set(e.client_tx_id, e);
          return { clientTxId: e.client_tx_id, status: "inserted" };
        }),
      ),
    paymentUpdates: async (batch) =>
      this.maybeFail("ledger_status", () =>
        batch.map((u) => {
          if (!this.ledger.has(u.ledger_client_tx_id)) return { clientTxId: u.client_tx_id, status: "rejected", reason: "entry_not_found" };
          this.updates.push(u);
          return { clientTxId: u.client_tx_id, status: "updated" };
        }),
      ),
  };
}

let db: OfflineDB;
let server: FakeServer;
let clock: number;
let n = 0;

const engine = (transport: SyncTransport = server.transport) => createSyncEngine({ db, transport, now: () => clock });

beforeEach(async () => {
  db = new OfflineDB(`sync-test-${n++}`);
  await db.open();
  server = new FakeServer();
  clock = 1_000_000;
  await db.products.bulkAdd([{ id: "p1", name: "Arroz", price: 600, stock: null, active: true, updatedAt: 0 }]);
});

const lines = [{ productId: "p1", name: "Arroz", price: 600, qty: 2 }]; // 1200
const buyer = (name: string, phone: string) => ({ buyerName: name, buyerPhone: phone, lines });
const queue = () => db.sync_queue.orderBy("seq").toArray();
const statusOf = async (entity: string) => (await queue()).filter((q) => q.entity === entity).map((q) => q.status);

describe("flujo offline: cliente nuevo -> pedido -> ledger", () => {
  it("sincroniza en orden customers -> orders -> ledger y traduce ids locales a ids del servidor", async () => {
    const o = await importOrder(buyer("Mohamed", "44010203"), db, () => clock);
    await closeOrder({ orderId: o.id, settlement: "partial", partialPaid: 500, method: "cash" }, db, () => clock);

    const report = await engine().syncNow();

    expect(server.calls).toEqual(["customer", "order", "ledger"]);
    expect(report.customer.synced).toBe(1);
    expect(report.order.synced).toBe(2); // alta + cierre
    expect(report.ledger.synced).toBe(2); // deuda + abono

    const customer = (await db.customers.get(o.customerId!))!;
    const order = (await db.orders.get(o.id))!;
    expect(customer.serverId).toBe("srv-c-1");
    expect(order.serverId).toBe("srv-o-2");
    for (const p of server.ledger.values()) {
      expect(p.customer_id).toBe("srv-c-1"); // no el id local
      expect(p.order_id).toBe("srv-o-2");
    }
    expect([...server.ledger.values()].map((p) => p.amount_mru).sort((a, b) => a - b)).toEqual([500, 1200]);
    expect((await queue()).every((q) => q.status === "synced")).toBe(true);
    expect((await db.ledger_entries.toArray()).every((e) => e.syncStatus === "synced")).toBe(true);
  });

  it("un segundo sync sin cambios no vuelve a llamar al servidor", async () => {
    const o = await importOrder(buyer("Mohamed", "44010203"), db, () => clock);
    await closeOrder({ orderId: o.id, settlement: "credit" }, db, () => clock);
    const e = engine();
    await e.syncNow();
    const calls = server.calls.length;
    await e.syncNow();
    expect(server.calls.length).toBe(calls);
  });
});

describe("reintentos sin duplicar", () => {
  it("500 en el ledger: backoff exponencial, no se reenvía antes de tiempo y al reintentar no hay duplicados", async () => {
    const o = await importOrder(buyer("Mohamed", "44010203"), db, () => clock);
    await closeOrder({ orderId: o.id, settlement: "credit" }, db, () => clock);
    server.failNext.ledger = new Error("HTTP 500");
    const e = engine();

    const r1 = await e.syncNow();
    expect(r1.customer.synced).toBe(1);
    expect(r1.ledger.retry).toBe(1);
    const [led] = (await queue()).filter((q) => q.entity === "ledger");
    expect(led).toMatchObject({ status: "pending", attempts: 1, lastError: "HTTP 500", nextRetryAt: clock + 2_000 });
    expect(server.ledger.size).toBe(0);

    // Aún no toca reintentar: no llama.
    await e.syncNow();
    expect(server.calls.filter((c) => c === "ledger")).toHaveLength(1);

    // Segundo fallo: espera doble.
    clock += 2_000;
    server.failNext.ledger = new Error("HTTP 500");
    await e.syncNow();
    const [led2] = (await queue()).filter((q) => q.entity === "ledger");
    expect(led2).toMatchObject({ attempts: 2, nextRetryAt: clock + 4_000 });

    clock += 4_000;
    const r3 = await e.syncNow();
    expect(r3.ledger.synced).toBe(1);
    expect(server.ledger.size).toBe(1);
    expect(await statusOf("ledger")).toEqual(["synced"]);
  });

  it("timeout con el lote ya aplicado en el servidor: el reintento devuelve 'duplicate' y no duplica", async () => {
    const o = await importOrder(buyer("Mohamed", "44010203"), db, () => clock);
    await closeOrder({ orderId: o.id, settlement: "credit" }, db, () => clock);
    server.applyThenFail = true;
    server.failNext.ledger = new Error("sync_timeout");
    const e = engine();

    await e.syncNow();
    expect(server.ledger.size).toBe(1); // el servidor lo guardó
    expect(await statusOf("ledger")).toEqual(["pending"]); // pero el cliente no lo sabe

    clock += 2_000;
    const r = await e.syncNow();
    expect(r.ledger.synced).toBe(1);
    expect(server.ledger.size).toBe(1);
    expect((await db.ledger_entries.toArray()).map((x) => x.syncStatus)).toEqual(["synced"]);
  });

  it("si falla el alta del cliente, pedidos y ledger quedan bloqueados (sin gastar intentos ni marcar conflicto)", async () => {
    const o = await importOrder(buyer("Mohamed", "44010203"), db, () => clock);
    await closeOrder({ orderId: o.id, settlement: "credit" }, db, () => clock);
    server.failNext.customer = new Error("HTTP 500");
    const e = engine();

    const r = await e.syncNow();
    expect(r.customer.retry).toBe(1);
    expect(r.order.blocked).toBe(2);
    expect(r.ledger.blocked).toBe(1);
    expect(server.calls).toEqual(["customer"]); // ni pedidos ni ledger se enviaron
    const q = await queue();
    expect(q.filter((x) => x.entity !== "customer").every((x) => x.status === "pending" && x.attempts === 0)).toBe(true);

    clock += 2_000;
    const r2 = await e.syncNow();
    expect([r2.customer.synced, r2.order.synced, r2.ledger.synced]).toEqual([1, 2, 1]);
  });

  it("backoffDelay: exponencial con tope", () => {
    expect([1, 2, 3, 4].map((a) => backoffDelay(a))).toEqual([2_000, 4_000, 8_000, 16_000]);
    expect(backoffDelay(30)).toBe(5 * 60_000);
  });
});

describe("conflictos parciales", () => {
  it("un rechazo no borra datos locales ni bloquea al resto; los dependientes del cliente rechazado pasan a conflict", async () => {
    const a = await importOrder(buyer("Ana", "44010203"), db, () => clock);
    const b = await importOrder(buyer("Beto", "44020304"), db, () => clock);
    await closeOrder({ orderId: a.id, settlement: "credit" }, db, () => clock);
    await closeOrder({ orderId: b.id, settlement: "credit" }, db, () => clock);
    server.reject.set(b.customerId!, "invalid_phone"); // el cliente B se rechaza

    const r = await engine().syncNow();

    expect(r.customer).toMatchObject({ synced: 1, conflict: 1 });
    expect(r.order).toMatchObject({ synced: 2, conflict: 2 });
    expect(r.ledger).toMatchObject({ synced: 1, conflict: 1 });

    // A completo en el servidor.
    expect(server.ledger.size).toBe(1);
    // B: marcado para revisión y con TODOS sus datos locales intactos.
    const bq = (await queue()).filter((q) => q.status === "conflict");
    expect(bq.map((q) => q.lastError).sort()).toEqual(["customer_conflict", "customer_conflict", "customer_conflict", "invalid_phone"]);
    expect(await db.customers.get(b.customerId!)).toBeDefined();
    expect(await db.orders.get(b.id)).toBeDefined();
    const bEntry = (await db.ledger_entries.where("customerId").equals(b.customerId!).toArray())[0]!;
    expect(bEntry).toMatchObject({ amount: 1200, syncStatus: "needs_review" });
    expect((await db.customers.get(b.customerId!))?.balance).toBe(1200);
  });

  it("rechazo de un asiento por versión/estado: solo ese queda en conflict; el resto del lote se sincroniza", async () => {
    const o = await importOrder(buyer("Ana", "44010203"), db, () => clock);
    await closeOrder({ orderId: o.id, settlement: "partial", partialPaid: 500, method: "cash" }, db, () => clock);
    const [debt, payment] = (await queue()).filter((q) => q.entity === "ledger");
    server.reject.set(debt!.clientTxId, "version_conflict");

    const r = await engine().syncNow();
    expect(r.ledger).toMatchObject({ synced: 1, conflict: 1 });
    expect(server.ledger.has(payment!.clientTxId)).toBe(true);
    const after = await queue();
    expect(after.find((q) => q.seq === debt!.seq)).toMatchObject({ status: "conflict", lastError: "version_conflict" });
    expect((await db.ledger_entries.get(debt!.entityId))?.syncStatus).toBe("needs_review");

    // Resuelto el motivo, se reencola sin perder nada.
    server.reject.clear();
    expect(await requeueConflicts(db)).toBe(1);
    const r2 = await engine().syncNow();
    expect(r2.ledger.synced).toBe(1);
    expect(server.ledger.size).toBe(2);
    expect((await queue()).every((q) => q.status === "synced")).toBe(true);
  });

  it("pedido rechazado por referencia faltante: sus asientos pasan a conflict, otros asientos no", async () => {
    const o = await importOrder(buyer("Ana", "44010203"), db, () => clock);
    await closeOrder({ orderId: o.id, settlement: "credit" }, db, () => clock);
    // Asiento suelto (sin pedido) del mismo cliente.
    await db.transaction("rw", db.customers, db.ledger_entries, db.sync_queue, () =>
      appendLedgerEntry(db, { customerId: o.customerId!, kind: "payment", amount: 100, method: "cash" }, clock),
    );
    // El servidor "pierde" el cliente tras confirmarlo: los pedidos vuelven rechazados.
    const tr = server.transport;
    const flaky: SyncTransport = { ...tr, orders: async (b) => b.map((x) => ({ clientTxId: x.client_tx_id, status: "rejected", reason: "customer_not_found" })) };

    const r = await engine(flaky).syncNow();
    expect(r.order.conflict).toBe(2);
    expect(r.ledger).toMatchObject({ synced: 1, conflict: 1 });
    expect(await db.orders.get(o.id)).toBeDefined();
  });
});

describe("mapeo de ids y requeue", () => {
  it("traducir ids al enviar no altera la cola ni las referencias locales ni el clientTxId", async () => {
    const o = await importOrder(buyer("Ana", "44010203"), db, () => clock);
    await closeOrder({ orderId: o.id, settlement: "credit" }, db, () => clock);
    const before = await queue();
    await engine().syncNow();
    const after = await queue();

    expect(after.map((q) => q.clientTxId)).toEqual(before.map((q) => q.clientTxId));
    expect(after.map((q) => q.payload)).toEqual(before.map((q) => q.payload)); // siguen con ids locales
    // Las referencias locales en Dexie no cambian: solo se añade serverId.
    expect((await db.orders.get(o.id))?.customerId).toBe(o.customerId);
    const entry = (await db.ledger_entries.toArray())[0]!;
    expect(entry).toMatchObject({ customerId: o.customerId, orderId: o.id });
    expect((await db.customers.get(o.customerId!))?.id).toBe(o.customerId);
  });

  it("requeueConflicts('customer') también reactiva pedidos y asientos que dependían de él", async () => {
    const o = await importOrder(buyer("Beto", "44020304"), db, () => clock);
    await closeOrder({ orderId: o.id, settlement: "credit" }, db, () => clock);
    server.reject.set(o.customerId!, "invalid_phone");
    await engine().syncNow();
    expect((await queue()).every((q) => q.status === "conflict")).toBe(true);

    server.reject.clear();
    expect(await requeueConflicts(db, "customer")).toBe(4); // cliente + 2 pedidos + 1 asiento
    const r = await engine().syncNow();
    expect([r.customer.synced, r.order.synced, r.ledger.synced]).toEqual([1, 2, 1]);
    expect((await queue()).every((q) => q.status === "synced")).toBe(true);
  });

  it("no arrastra rechazos propios: un asiento rechazado por el servidor no se reactiva al reencolar clientes", async () => {
    const o = await importOrder(buyer("Ana", "44010203"), db, () => clock);
    await closeOrder({ orderId: o.id, settlement: "credit" }, db, () => clock);
    const [led] = (await queue()).filter((q) => q.entity === "ledger");
    server.reject.set(led!.clientTxId, "version_conflict");
    await engine().syncNow();
    expect(await requeueConflicts(db, "customer")).toBe(0);
    expect(await requeueConflicts(db, "ledger")).toBe(1);
  });
});

describe("anti-concurrencia", () => {
  it("dos disparos simultáneos comparten un único sync", async () => {
    await importOrder(buyer("Ana", "44010203"), db, () => clock);
    let release!: () => void;
    const gate = new Promise<void>((res) => (release = res));
    let customerCalls = 0;
    const slow: SyncTransport = {
      ...server.transport,
      customers: async (b) => {
        customerCalls++;
        await gate;
        return server.transport.customers(b);
      },
    };
    const e = engine(slow);
    const states: boolean[] = [];
    e.subscribe((x) => states.push(x));

    const p1 = e.syncNow();
    const p2 = e.syncNow();
    expect(p2).toBe(p1);
    expect(e.isRunning()).toBe(true);
    release();
    await p1;
    expect(customerCalls).toBe(1);
    expect(e.isRunning()).toBe(false);
    expect(states).toEqual([true, false]);
    expect(server.customers.size).toBe(1);
  });
});

describe("migración Dexie v3 -> v4", () => {
  it("convierte la cola antigua y encola clientes y pedidos ya existentes", async () => {
    const name = `sync-mig-${n++}`;
    const old = new Dexie(name);
    old.version(1).stores({
      customers: "id, phone, updatedAt",
      ledger_entries: "id, &clientTxId, customerId, [customerId+createdAt], syncStatus",
      sync_queue: "++seq, &clientTxId, status, nextAttemptAt",
    });
    old.version(2).stores({
      ledger_entries: "id, &clientTxId, customerId, [customerId+createdAt], syncStatus, orderId",
      products: "id, active, name",
      orders: "id, customerId, createdAt",
      settings: "key",
    });
    old.version(3).stores({ orders: "id, customerId, createdAt, sourceId" });
    await old.open();
    await old.table("customers").add({ id: "c1", name: "Ana", phone: "22244010203", balance: 100, updatedAt: 5 });
    await old.table("orders").add({
      id: "o1", customerId: "c1", buyerName: "Ana", buyerPhone: "22244010203", lines: [], total: 100, paid: 0, createdAt: 6,
    });
    await old.table("sync_queue").add({
      clientTxId: "tx1", entryId: "e1", payload: { client_tx_id: "tx1" }, status: "needs_review", attempts: 3, nextAttemptAt: 9, createdAt: 7,
    });
    old.close();

    const migrated = new OfflineDB(name);
    await migrated.open();
    const q = await migrated.sync_queue.orderBy("seq").toArray();
    expect(q[0]).toMatchObject({ entity: "ledger", entityId: "e1", status: "conflict", nextRetryAt: 9, attempts: 3 });
    expect(q.slice(1).map((x) => x.entity).sort()).toEqual(["customer", "order"]);
    expect(q.every((x) => x.status !== "synced")).toBe(true);
    migrated.close();
  });
});

describe("createSupabaseTransport", () => {
  const rpcOk = (results: unknown) => ({ rpc: async () => ({ data: { results }, error: null }) });

  it("mapea resultados y usa el RPC correcto", async () => {
    const seen: string[] = [];
    const client = {
      rpc: async (fn: string) => {
        seen.push(fn);
        return { data: { results: [{ client_tx_id: "t", status: "inserted", reason: null, server_id: "s1" }] }, error: null };
      },
    };
    const t = createSupabaseTransport(client, "store");
    expect(await t.customers([])).toEqual([{ clientTxId: "t", status: "inserted", reason: null, serverId: "s1" }]);
    await t.orders([]);
    await t.ledger([]);
    expect(seen).toEqual(["sync_customers_batch", "sync_orders_batch", "sync_ledger_batch"]);
  });

  it("lanza ante error del servidor, respuesta inválida o timeout (transitorio para el motor)", async () => {
    await expect(createSupabaseTransport({ rpc: async () => ({ data: null, error: { message: "boom" } }) }, "s").ledger([])).rejects.toThrow("boom");
    await expect(createSupabaseTransport(rpcOk([{ client_tx_id: "t", status: "weird" }]), "s").ledger([])).rejects.toThrow("invalid_sync_response");
    const hang = { rpc: () => new Promise<never>(() => {}) };
    await expect(createSupabaseTransport(hang, "s", 10).customers([])).rejects.toThrow("sync_timeout");
  });

  it("23505 (unique_violation) NO es transitorio: aísla el elemento y lo rechaza con duplicate_payment_ref", async () => {
    const calls: number[] = [];
    const client = {
      rpc: async (_fn: string, args: Record<string, unknown>) => {
        const batch = args.p_entries as { client_tx_id: string; reference_code?: string }[];
        calls.push(batch.length);
        if (batch.some((e) => e.reference_code === "DUP")) return { data: null, error: { message: 'duplicate key value violates unique constraint "ledger_store_payment_ref_uq"', code: "23505" } };
        return { data: { results: batch.map((e) => ({ client_tx_id: e.client_tx_id, status: "inserted", reason: null })) }, error: null };
      },
    };
    const t = createSupabaseTransport(client, "store");
    const res = await t.ledger([
      { client_tx_id: "a", reference_code: "OK1" },
      { client_tx_id: "b", reference_code: "DUP" },
    ] as unknown as LedgerPayload[]);
    expect(res).toEqual([
      { clientTxId: "a", status: "inserted", reason: null, serverId: null },
      { clientTxId: "b", status: "rejected", reason: "duplicate_payment_ref", serverId: null },
    ]);
    expect(calls).toEqual([2, 1, 1]); // lote -> 23505 -> uno a uno
  });

  it("23505 en error.cause.code se detecta igual; otra restricción única => unique_violation (también definitivo)", async () => {
    const mk = (error: RpcError) => ({ rpc: async () => ({ data: null, error }) });
    const one = [{ client_tx_id: "x" }] as unknown as LedgerPayload[];
    const viaCause = await createSupabaseTransport(mk({ message: "payment_ref taken", cause: { code: "23505" } }), "s").ledger(one);
    expect(viaCause[0]).toMatchObject({ status: "rejected", reason: "duplicate_payment_ref" });
    const other = await createSupabaseTransport(mk({ message: 'violates unique constraint "foo_key"', code: "23505" }), "s").ledger(one);
    expect(other[0]).toMatchObject({ status: "rejected", reason: "unique_violation" });
  });
});

describe("antifraude: estado de pago y referencias duplicadas", () => {
  async function customerWithDebt(debt = 1000) {
    const o = await importOrder(buyer("Ana", "44010203"), db, () => clock);
    const customerId = o.customerId!;
    await db.transaction("rw", db.customers, db.ledger_entries, db.sync_queue, () =>
      appendLedgerEntry(db, { customerId, kind: "debt", amount: debt }, clock),
    );
    return customerId;
  }
  const addPayment = (customerId: string, amount: number, ref?: string) =>
    db.transaction("rw", db.customers, db.ledger_entries, db.sync_queue, () =>
      appendLedgerEntry(db, { customerId, kind: "payment", amount, method: "bankily", ...(ref ? { referenceCode: ref } : {}) }, clock),
    );

  it("el abono nace pendiente (no descuenta), la confirmación se encola y llega DESPUÉS del asiento", async () => {
    const customerId = await customerWithDebt();
    const { entry, balance } = await addPayment(customerId, 400, " ab 12 ");
    expect(entry).toMatchObject({ status: "pending_verification", referenceCode: "AB12" });
    expect(balance).toBe(1000);

    const confirmed = await setPaymentStatus(entry.id, "verified", { userId: "user-1" }, db, () => clock);
    expect(confirmed.balance).toBe(600);
    expect(await db.ledger_entries.get(entry.id)).toMatchObject({ status: "verified", verifiedAt: clock, verifiedBy: "user-1" });

    await engine().syncNow();
    expect(server.calls).toEqual(["customer", "order", "ledger", "ledger_status"]);
    expect(server.ledger.get(entry.clientTxId)).toMatchObject({ status: "pending_verification", reference_code: "AB12" });
    expect(server.updates).toHaveLength(1);
    expect(server.updates[0]).toMatchObject({
      ledger_client_tx_id: entry.clientTxId,
      status: "verified",
      reference_code: "AB12",
      verified_at: new Date(clock).toISOString(),
    });
    expect((await queue()).every((q) => q.status === "synced")).toBe(true);
  });

  it("si el asiento queda bloqueado, el cambio de estado espera (no se envía por delante)", async () => {
    const customerId = await customerWithDebt();
    const { entry } = await addPayment(customerId, 400, "X1");
    await setPaymentStatus(entry.id, "rejected", {}, db, () => clock);
    server.failNext.ledger = new Error("HTTP 500");

    const r = await engine().syncNow();
    expect(r.ledger.retry).toBe(2); // deuda + abono
    expect(r.ledger_status.blocked).toBe(1);
    expect(server.updates).toHaveLength(0);
  });

  it("el servidor rechaza por referencia duplicada: sin reintentos, abono rechazado en local, saldo recalculado y motivo visible", async () => {
    const customerId = await customerWithDebt();
    server.refs.set("AB12", "otro-dispositivo"); // ya ocupada en el servidor, el local no lo sabe
    const { entry } = await addPayment(customerId, 400, "ab12");
    await setPaymentStatus(entry.id, "verified", {}, db, () => clock);
    expect((await db.customers.get(customerId))?.balance).toBe(600);

    const e = engine();
    const r = await e.syncNow();
    expect(r.ledger.conflict).toBe(1);
    expect(await db.ledger_entries.get(entry.id)).toMatchObject({ status: "rejected", syncError: "duplicate_payment_ref", syncStatus: "needs_review" });
    expect((await db.customers.get(customerId))?.balance).toBe(1000); // ya no descuenta
    expect((await queue()).filter((q) => q.entity === "ledger_status" || (q.entity === "ledger" && q.entityId === entry.id))).toEqual([]);

    const calls = server.calls.length;
    clock += 10 * 60_000;
    await e.syncNow();
    expect(server.calls.length).toBe(calls); // no hay bucle de reintentos
    expect(server.updates).toHaveLength(0);
  });

  it("reintentar un lote ya aplicado (timeout) con referencia NO se confunde con un duplicado", async () => {
    const customerId = await customerWithDebt();
    const { entry } = await addPayment(customerId, 400, "AB12");
    server.applyThenFail = true;
    server.failNext.ledger = new Error("sync_timeout");
    const e = engine();
    await e.syncNow();
    clock += 2_000;
    const r = await e.syncNow();
    expect(r.ledger).toMatchObject({ synced: 2, conflict: 0 }); // deuda + abono, ninguno como duplicado
    expect((await db.ledger_entries.get(entry.id))?.status).toBe("pending_verification");
  });
});
