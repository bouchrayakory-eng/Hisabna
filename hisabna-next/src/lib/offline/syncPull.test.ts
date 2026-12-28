import { beforeEach, describe, expect, it } from "vitest";
import { SYNC_OWNER_KEY } from "../supabase/activeStore";
import { createCustomer } from "./customers";
import { OfflineDB } from "./db";
import { PULL_AT_KEY, PULL_ERROR_KEY, type RemoteData } from "./pull";
import { createSyncEngine, type ItemResult, type SyncTransport } from "./sync";

let db: OfflineDB;
let n = 0;

beforeEach(async () => {
  db = new OfflineDB(`sync-pull-test-${n++}`);
  await db.open();
  await db.settings.put({ key: SYNC_OWNER_KEY, value: "S1" });
});

const ok = (clientTxId: string, serverId: string): ItemResult => ({ clientTxId, status: "inserted", serverId });

function transport(pull?: SyncTransport["pull"]): SyncTransport & { order: string[] } {
  const order: string[] = [];
  return {
    order,
    customers: async (b) => {
      order.push("push");
      return b.map((c) => ok(c.client_tx_id, `srv-${c.client_customer_id}`));
    },
    products: async (b) => b.map((p) => ok(p.client_tx_id, `srv-${p.client_product_id}`)),
    stock: async () => [],
    orders: async () => [],
    ledger: async () => [],
    paymentUpdates: async () => [],
    ...(pull ? { pull: async () => (order.push("pull"), pull()) } : {}),
  };
}

const remote = (): RemoteData => ({
  storeId: "S1",
  products: [],
  customers: [{ id: "srv-m", client_customer_id: "mobile-1", name: "Mariem", phone: "22236112233", notes: null }],
  orders: [],
  ledger: [],
});

describe("el motor descarga lo creado en otro dispositivo", () => {
  it("sube primero lo propio y después descarga: el cliente del móvil aparece aquí sin duplicar el propio", async () => {
    const mine = await createCustomer({ name: "Ana", phone: "44010203" }, db);
    const t = transport(async () => ({
      ...remote(),
      customers: [...remote().customers, { id: `srv-${mine.id}`, client_customer_id: mine.id, name: "Ana", phone: mine.phone, notes: null }],
    }));
    await createSyncEngine({ transport: t, db }).syncNow();
    expect(t.order).toEqual(["push", "pull"]);
    expect((await db.customers.toArray()).map((c) => c.name).sort()).toEqual(["Ana", "Mariem"]);
    expect((await db.customers.get(mine.id))?.serverId).toBe(`srv-${mine.id}`);
    expect((await db.settings.get(PULL_ERROR_KEY))?.value).toBeUndefined();
    expect(Number((await db.settings.get(PULL_AT_KEY))?.value)).toBeGreaterThan(0);
  });

  it("un fallo de descarga NO es silencioso (error exacto en settings), no rompe la subida y se limpia al recuperarse", async () => {
    await createCustomer({ name: "Ana", phone: "44010203" }, db);
    let fail = true;
    const t = transport(async () => {
      if (fail) throw new Error("customers: permission denied for table customers [42501]");
      return remote();
    });
    const engine = createSyncEngine({ transport: t, db });
    const report = await engine.syncNow();
    expect(report.customer.synced).toBe(1); // la subida salió bien
    expect((await db.settings.get(PULL_ERROR_KEY))?.value).toBe("customers: permission denied for table customers [42501]");
    fail = false;
    await engine.syncNow();
    expect(await db.settings.get(PULL_ERROR_KEY)).toBeUndefined();
    expect(await db.customers.count()).toBe(2);
  });

  it("si la tienda descargada no es la dueña de los datos locales, no importa nada y lo avisa", async () => {
    const t = transport(async () => ({ ...remote(), storeId: "OTRA" }));
    await createSyncEngine({ transport: t, db }).syncNow();
    expect(await db.customers.count()).toBe(0);
    expect((await db.settings.get(PULL_ERROR_KEY))?.value).toMatch(/store_mismatch/);
  });

  it("sin pull en el transporte (solo subida) todo sigue como antes", async () => {
    await createCustomer({ name: "Ana", phone: "44010203" }, db);
    const t = transport();
    expect((await createSyncEngine({ transport: t, db }).syncNow()).customer.synced).toBe(1);
    expect(t.order).toEqual(["push"]);
  });
});
