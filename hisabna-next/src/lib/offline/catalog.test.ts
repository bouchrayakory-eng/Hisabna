import { beforeEach, describe, expect, it } from "vitest";
import { archiveProduct, restoreProduct } from "./catalog";
import { OfflineDB } from "./db";

let db: OfflineDB;
let n = 0;

beforeEach(async () => {
  db = new OfflineDB(`catalog-test-${n++}`);
  await db.open();
  await db.products.add({ id: "p1", name: "Arroz", price: 600, stock: 5, active: true, updatedAt: 0 });
});

describe("baja lógica de productos", () => {
  it("archivar conserva la fila (y por tanto los pedidos antiguos) y deshacer la reactiva", async () => {
    await archiveProduct("p1", 10, db);
    expect(await db.products.get("p1")).toMatchObject({ id: "p1", name: "Arroz", price: 600, stock: 5, active: false, updatedAt: 10 });
    await restoreProduct("p1", 20, db);
    expect(await db.products.get("p1")).toMatchObject({ name: "Arroz", price: 600, stock: 5, active: true, updatedAt: 20 });
  });
});
