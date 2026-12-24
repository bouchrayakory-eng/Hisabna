import { beforeEach, describe, expect, it } from "vitest";
import { OfflineDB } from "../offline/db";
import {
  ACTIVE_STORE_KEY,
  SYNC_OWNER_KEY,
  claimSyncOwner,
  clearActiveStore,
  discardLocalData,
  hasCachedStore,
  isKeepLocal,
  resolveActiveStore,
  resolveActiveStoreDetailed,
  setKeepLocal,
  type StoreCache,
} from "./activeStore";

const memCache = (): StoreCache & { map: Map<string, string> } => {
  const map = new Map<string, string>();
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
};

describe("resolveActiveStore", () => {
  it("consulta al servidor una vez, cachea y luego funciona offline", async () => {
    const cache = memCache();
    let calls = 0;
    const list = async () => (calls++, ["store-1", "store-2"]);
    expect(await resolveActiveStore("u1", cache, list)).toBe("store-1");
    const offline = async (): Promise<string[]> => {
      throw new Error("network");
    };
    expect(await resolveActiveStore("u1", cache, offline)).toBe("store-1");
    expect(calls).toBe(1);
  });

  it("no reutiliza la caché de otro usuario", async () => {
    const cache = memCache();
    await resolveActiveStore("u1", cache, async () => ["store-1"]);
    expect(await resolveActiveStore("u2", cache, async () => ["store-9"])).toBe("store-9");
  });

  it("sin red/sin tiendas/caché corrupta -> null o refetch, sin lanzar", async () => {
    const cache = memCache();
    expect(await resolveActiveStore("u1", cache, async () => { throw new Error("x"); })).toBeNull();
    expect(await resolveActiveStore("u1", cache, async () => [])).toBeNull();
    cache.setItem(ACTIVE_STORE_KEY, "{no json");
    expect(await resolveActiveStore("u1", cache, async () => ["s"])).toBe("s");
    clearActiveStore(cache);
    expect(cache.map.size).toBe(0);
  });
});

describe("claimSyncOwner", () => {
  let db: OfflineDB;
  let n = 0;
  beforeEach(async () => {
    db = new OfflineDB(`owner-${n++}`);
    await db.open();
  });

  it("fija la tienda en el primer uso y bloquea otra distinta", async () => {
    expect(await claimSyncOwner(db, "A")).toBe(true);
    expect(await claimSyncOwner(db, "A")).toBe(true);
    expect(await claimSyncOwner(db, "B")).toBe(false);
  });
});

describe("resolveActiveStoreDetailed", () => {
  it("distingue 'sin tienda' (servidor respondió vacío) de 'no disponible' (error)", async () => {
    const cache = memCache();
    expect(await resolveActiveStoreDetailed("u1", cache, async () => [])).toEqual({ kind: "none" });
    expect(
      await resolveActiveStoreDetailed("u1", cache, async () => {
        throw new Error("net");
      }),
    ).toEqual({ kind: "unavailable" });
    expect(hasCachedStore(cache)).toBe(false);
    expect(await resolveActiveStoreDetailed("u1", cache, async () => ["s1"])).toEqual({ kind: "found", storeId: "s1" });
    expect(hasCachedStore(cache)).toBe(true);
  });
});

describe("keepLocal", () => {
  it("es por usuario+tienda y se borra al cerrar sesión", () => {
    const cache = memCache();
    setKeepLocal(cache, "u1", "A");
    expect(isKeepLocal(cache, "u1", "A")).toBe(true);
    expect(isKeepLocal(cache, "u1", "B")).toBe(false);
    clearActiveStore(cache);
    expect(isKeepLocal(cache, "u1", "A")).toBe(false);
  });
});

describe("discardLocalData", () => {
  it("borra datos y cola, y deja la nueva tienda como dueña", async () => {
    const db = new OfflineDB("discard-1");
    await db.open();
    await claimSyncOwner(db, "A");
    await db.customers.add({ id: "c1", name: "X", phone: "22244000000", balance: 500, updatedAt: 1 });
    await discardLocalData(db, "B");
    expect(await db.customers.count()).toBe(0);
    expect(await db.sync_queue.count()).toBe(0);
    expect((await db.settings.get(SYNC_OWNER_KEY))?.value).toBe("B");
    expect(await claimSyncOwner(db, "B")).toBe(true);
    expect(await claimSyncOwner(db, "A")).toBe(false);
  });
});
