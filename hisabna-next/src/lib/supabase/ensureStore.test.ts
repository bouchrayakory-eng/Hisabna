import { describe, expect, it, vi } from "vitest";
import { ensureStore, type StoresApi } from "./ensureStore";

const api = (ids: string[], insert: StoresApi["insert"] = vi.fn(async () => {})): StoresApi => ({ listIds: async () => ids, insert });
/** Simula el servidor: la fila solo es visible tras insertar (o nunca, si RLS de SELECT la oculta). */
const serverApi = (visibleAfterInsert: boolean, insert: StoresApi["insert"] = vi.fn(async () => {})): StoresApi => {
  let ids: string[] = [];
  return {
    listIds: async () => ids,
    insert: async (row) => {
      await insert(row);
      if (visibleAfterInsert) ids = ["s1"];
    },
  };
};

describe("ensureStore", () => {
  it("crea la tienda con owner_id = usuario actual cuando no hay ninguna", async () => {
    const insert = vi.fn(async (_row: { owner_id: string; name: string }) => {});
    expect(await ensureStore("u1", "  Mi   tienda ", serverApi(true, insert))).toBe("created");
    expect(insert).toHaveBeenCalledWith({ owner_id: "u1", name: "Mi tienda" });
  });

  it("si ya hay tienda no crea otra", async () => {
    const insert = vi.fn(async (_row: { owner_id: string; name: string }) => {});
    expect(await ensureStore("u1", "X", api(["s1"], insert))).toBe("already_linked");
    expect(insert).not.toHaveBeenCalled();
  });

  it("nombre vacío -> nombre por defecto; los errores se propagan", async () => {
    const insert = vi.fn(async (_row: { owner_id: string; name: string }) => {});
    await ensureStore("u1", "   ", serverApi(true, insert));
    expect(insert).toHaveBeenCalledWith({ owner_id: "u1", name: "Hisabna" });
    await expect(ensureStore("u1", "X", api([], vi.fn(async () => Promise.reject(new Error("rls")))))).rejects.toThrow("rls");
  });

  it("tras crear la tienda es visible para el usuario (no queda en bucle)", async () => {
    expect(await ensureStore("u1", "X", serverApi(true))).toBe("created");
  });

  it("si el INSERT pasa pero la fila no es visible (RLS select) lanza store_not_visible", async () => {
    await expect(ensureStore("u1", "X", serverApi(false))).rejects.toThrow("store_not_visible");
  });
});
