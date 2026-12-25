import { describe, expect, it, vi } from "vitest";
import { ensureStore, type StoresApi } from "./ensureStore";

const api = (ids: string[], insert = vi.fn(async () => {})): StoresApi => ({ listIds: async () => ids, insert });

describe("ensureStore", () => {
  it("crea la tienda con owner_id = usuario actual cuando no hay ninguna", async () => {
    const insert = vi.fn(async () => {});
    expect(await ensureStore("u1", "  Mi   tienda ", api([], insert))).toBe("created");
    expect(insert).toHaveBeenCalledWith({ owner_id: "u1", name: "Mi tienda" });
  });

  it("si ya hay tienda no crea otra", async () => {
    const insert = vi.fn(async () => {});
    expect(await ensureStore("u1", "X", api(["s1"], insert))).toBe("already_linked");
    expect(insert).not.toHaveBeenCalled();
  });

  it("nombre vacío -> nombre por defecto; los errores se propagan", async () => {
    const insert = vi.fn(async () => {});
    await ensureStore("u1", "   ", api([], insert));
    expect(insert).toHaveBeenCalledWith({ owner_id: "u1", name: "Hisabna" });
    await expect(ensureStore("u1", "X", api([], vi.fn(async () => Promise.reject(new Error("rls")))))).rejects.toThrow("rls");
  });
});
