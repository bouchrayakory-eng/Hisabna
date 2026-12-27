import { describe, expect, it } from "vitest";
import { ACTIVE_STORE_KEY, revalidateActiveStore, type StoreCache } from "./activeStore";

const makeCache = (initial: Record<string, string> = {}): StoreCache & { map: Map<string, string> } => {
  const map = new Map(Object.entries(initial));
  return { map, getItem: (k) => map.get(k) ?? null, setItem: (k, v) => void map.set(k, v), removeItem: (k) => void map.delete(k) };
};
const cached = (userId: string, storeId: string) => ({ [ACTIVE_STORE_KEY]: JSON.stringify({ userId, storeId }) });

describe("revalidateActiveStore (la caché de tienda no es la verdad)", () => {
  it("same: la caché coincide con la tienda más antigua del servidor", async () => {
    const c = makeCache(cached("u1", "A"));
    expect(await revalidateActiveStore("u1", c, async () => ["A"])).toBe("same");
  });

  it("changed: la caché apuntaba a otra tienda (obsoleta) -> se corrige a la del servidor", async () => {
    const c = makeCache(cached("u1", "VIEJA"));
    expect(await revalidateActiveStore("u1", c, async () => ["A"])).toBe("changed");
    expect(JSON.parse(c.map.get(ACTIVE_STORE_KEY)!)).toEqual({ userId: "u1", storeId: "A" });
  });

  it("changed: el servidor responde sin tiendas -> se borra la caché", async () => {
    const c = makeCache(cached("u1", "A"));
    expect(await revalidateActiveStore("u1", c, async () => [])).toBe("changed");
    expect(c.map.has(ACTIVE_STORE_KEY)).toBe(false);
  });

  it("unknown: sin red/permisos no se toca la caché (el modo offline sigue funcionando)", async () => {
    const c = makeCache(cached("u1", "A"));
    expect(await revalidateActiveStore("u1", c, () => Promise.reject(new Error("offline")))).toBe("unknown");
    expect(JSON.parse(c.map.get(ACTIVE_STORE_KEY)!).storeId).toBe("A");
  });

  it("unknown: la caché es de OTRO usuario -> no se usa ni se modifica", async () => {
    const c = makeCache(cached("otro", "X"));
    expect(await revalidateActiveStore("u1", c, async () => ["A"])).toBe("unknown");
    expect(JSON.parse(c.map.get(ACTIVE_STORE_KEY)!).storeId).toBe("X");
  });
});
