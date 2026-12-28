import { beforeEach, describe, expect, it } from "vitest";
import { OfflineDB } from "../offline/db";
import { ACTIVE_STORE_KEY, SYNC_OWNER_KEY } from "./activeStore";
import { countUnsent, signOutAndWipe, wipeLocalData } from "./signOut";

let db: OfflineDB;
let n = 0;
const cache = () => {
  const m = new Map<string, string>([[ACTIVE_STORE_KEY, '{"userId":"u1","storeId":"A"}'], ["hisabna.theme", "dark"]]);
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), m };
};

beforeEach(async () => {
  db = new OfflineDB(`signout-test-${n++}`);
  await db.open();
  await db.settings.bulkPut([{ key: SYNC_OWNER_KEY, value: "A" }, { key: "shopName", value: "Tienda A" }]);
  await db.customers.add({ id: "c1", name: "Ana", phone: "22244010203", balance: 0, updatedAt: 0 });
  await db.products.add({ id: "p1", name: "Arroz", price: 600, stock: 1, active: true, updatedAt: 0 });
  await db.audit_log.add({ id: "a1", entityType: "product", entityId: "p1", action: "soft_delete", summary: {} as never, createdAt: 1, syncStatus: "pending" });
});

describe("cierre de sesión limpio", () => {
  it("countUnsent cuenta cola sin subir (incluye conflictos) y auditoría pendiente", async () => {
    expect(await countUnsent(db)).toBe(1);
    await db.sync_queue.add({ entity: "product", entityId: "p1", clientTxId: "t1", payload: {} as never, status: "conflict", attempts: 0, nextRetryAt: 0, lastError: "x", createdAt: 0 });
    await db.sync_queue.add({ entity: "product", entityId: "p1", clientTxId: "t2", payload: {} as never, status: "synced", attempts: 0, nextRetryAt: 0, lastError: null, createdAt: 0 });
    expect(await countUnsent(db)).toBe(2);
  });

  it("wipeLocalData vacía IndexedDB y la tienda activa, pero no el tema", async () => {
    const c = cache();
    await wipeLocalData(db, c);
    expect(await db.customers.count()).toBe(0);
    expect(await db.products.count()).toBe(0);
    expect(await db.settings.count()).toBe(0);
    expect(await db.audit_log.count()).toBe(0);
    expect(c.m.has(ACTIVE_STORE_KEY)).toBe(false);
    expect(c.m.get("hisabna.theme")).toBe("dark");
  });

  it("signOutAndWipe: cierra y borra; si signOut falla NO borra nada", async () => {
    const c = cache();
    await expect(signOutAndWipe({ auth: { signOut: async () => ({ error: new Error("red") }) } }, db, c)).rejects.toThrow("red");
    expect(await db.customers.count()).toBe(1);
    expect(c.m.has(ACTIVE_STORE_KEY)).toBe(true);
    await signOutAndWipe({ auth: { signOut: async () => ({ error: null }) } }, db, c);
    expect(await db.customers.count()).toBe(0);
  });
});
