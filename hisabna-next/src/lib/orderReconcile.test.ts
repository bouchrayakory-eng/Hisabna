import { describe, expect, it } from "vitest";
import type { LocalProduct } from "./offline/db";
import { parseOrderMessage, toB64Url } from "./orderLink";
import { reconcileOrder } from "./orderReconcile";

const prod = (id: string, price: number, active = true): LocalProduct => ({ id, name: `P-${id}`, price, stock: null, active, updatedAt: 0 });
const catalog = [prod("a", 600), prod("b", 100), prod("old", 50, false)];
const line = (productId: string, price: number, qty = 1) => ({ productId, name: "x", price, qty });

describe("reconcileOrder", () => {
  it("sin diferencias: sin avisos y mismo total", () => {
    const r = reconcileOrder([line("a", 600, 2), line("b", 100)], catalog);
    expect(r.total).toBe(1300);
    expect(r.difference).toBe(0);
    expect(r.changes).toEqual([]);
    expect(r.needsReview).toBe(false);
  });

  it("precio alterado en HSB1: manda el catálogo y se informa la diferencia", () => {
    const r = reconcileOrder([line("a", 1, 2), line("b", 100)], catalog);
    expect(r.total).toBe(1300);
    expect(r.payloadTotal).toBe(102);
    expect(r.difference).toBe(1198);
    expect(r.changes).toHaveLength(1);
    expect(r.changes[0]).toMatchObject({ payloadPrice: 1, priceChanged: true });
    expect(r.changes[0]?.line).toEqual({ productId: "a", name: "P-a", price: 600, qty: 2 });
    expect(r.needsReview).toBe(false);
  });

  it("producto inexistente: conserva el importe del mensaje y exige revisión", () => {
    const r = reconcileOrder([line("zzz", 70, 3)], catalog);
    expect(r.warnings[0]?.status).toBe("missing");
    expect(r.total).toBe(210);
    expect(r.changes).toEqual([]);
    expect(r.needsReview).toBe(true);
  });

  it("producto archivado: usa precio del catálogo y exige revisión", () => {
    const r = reconcileOrder([line("old", 5, 2)], catalog);
    expect(r.warnings[0]?.status).toBe("archived");
    expect(r.total).toBe(100);
    expect(r.needsReview).toBe(true);
  });

  it("HSB1 malformado: parseOrderMessage devuelve null sin lanzar", () => {
    expect(parseOrderMessage("HSB1:%%%")).toBeNull();
    expect(parseOrderMessage("HSB1:" + toB64Url("{no json"))).toBeNull();
    expect(parseOrderMessage("HSB1:AAAA")).toBeNull();
    expect(parseOrderMessage("HSB1:" + toB64Url(JSON.stringify({ b: "m", t: "1", l: [["p", "n", "9", 1]] })))).toBeNull();
  });
});
