import { beforeEach, describe, expect, it } from "vitest";
import { SYNC_OWNER_KEY } from "../supabase/activeStore";
import { countPendingAudit, flushAudit, listAudit, mergeRemoteAudit, recordAudit, recordAuditSafe, type AuditRow } from "./audit";
import { archiveProduct } from "./catalog";
import { OfflineDB } from "./db";
import { appendLedgerEntry, setPaymentStatus } from "./ledger";

let db: OfflineDB;
let n = 0;

beforeEach(async () => {
  db = new OfflineDB(`audit-test-${n++}`);
  await db.open();
});

const base = { entityType: "product", entityId: "p1", action: "soft_delete", summary: { name: "Arroz" } } as const;

describe("registro de auditoría", () => {
  it("guarda el registro en local como pendiente, con la tienda dueña y el actor", async () => {
    await db.settings.put({ key: SYNC_OWNER_KEY, value: "store-A" });
    const e = await recordAudit({ ...base, actorUserId: "u1" }, db, () => 5);
    expect(await db.audit_log.get(e.id)).toMatchObject({
      storeId: "store-A",
      actorUserId: "u1",
      entityType: "product",
      entityId: "p1",
      action: "soft_delete",
      summary: { name: "Arroz" },
      createdAt: 5,
      syncStatus: "pending",
    });
  });

  it("sin sesión ni tienda conocida guarda igualmente (sin actor ni tienda)", async () => {
    const e = await recordAudit(base, db);
    const row = await db.audit_log.get(e.id);
    expect(row?.actorUserId).toBeUndefined();
    expect(row?.storeId).toBeUndefined();
  });

  it("recordAuditSafe nunca lanza aunque falle la escritura", async () => {
    const broken = { audit_log: { add: () => Promise.reject(new Error("boom")) }, settings: db.settings } as unknown as OfflineDB;
    await expect(recordAuditSafe(base, broken)).resolves.toBeNull();
  });

  it("listAudit ordena por fecha desc, filtra por tipo y oculta otras tiendas", async () => {
    await db.settings.put({ key: SYNC_OWNER_KEY, value: "A" });
    await db.audit_log.bulkAdd([
      { id: "1", storeId: "A", entityType: "product", entityId: "x", action: "soft_delete", summary: {}, createdAt: 1, syncStatus: "pending" },
      { id: "2", storeId: "A", entityType: "payment", entityId: "y", action: "soft_delete", summary: {}, createdAt: 3, syncStatus: "pending" },
      { id: "3", storeId: "B", entityType: "product", entityId: "z", action: "soft_delete", summary: {}, createdAt: 2, syncStatus: "pending" },
      { id: "4", entityType: "product", entityId: "w", action: "soft_delete", summary: {}, createdAt: 4, syncStatus: "pending" },
    ]);
    expect((await listAudit(db)).map((e) => e.id)).toEqual(["4", "2", "1"]);
    expect((await listAudit(db, "product")).map((e) => e.id)).toEqual(["4", "1"]);
  });
});

describe("subida a Supabase (cola de respaldo)", () => {
  const seed = () =>
    db.audit_log.bulkAdd([
      { id: "1", storeId: "A", entityType: "product", entityId: "x", action: "soft_delete", summary: { name: "a" }, createdAt: 2, syncStatus: "pending" },
      { id: "2", entityType: "payment", entityId: "y", action: "soft_delete", summary: {}, createdAt: 1, actorUserId: "u1", syncStatus: "pending" },
      { id: "3", storeId: "B", entityType: "product", entityId: "z", action: "soft_delete", summary: {}, createdAt: 3, syncStatus: "pending" },
    ]);

  it("sube en orden los de su tienda y los sin tienda, mapea columnas y los marca como subidos", async () => {
    await seed();
    const sent: AuditRow[][] = [];
    expect(await flushAudit(db, "A", async (rows) => void sent.push(rows))).toBe(2);
    expect(sent[0]?.map((r) => r.id)).toEqual(["2", "1"]);
    expect(sent[0]?.[0]).toMatchObject({
      store_id: "A",
      actor_user_id: "u1",
      entity_type: "payment",
      entity_id: "y",
      action: "soft_delete",
      summary_json: {},
      created_at: new Date(1).toISOString(),
    });
    expect(sent[0]?.[1]?.actor_user_id).toBeNull();
    expect((await db.audit_log.get("2"))?.syncStatus).toBe("synced");
    expect((await db.audit_log.get("2"))?.storeId).toBe("A");
    expect((await db.audit_log.get("3"))?.syncStatus).toBe("pending"); // otra tienda: no se toca
    expect(await flushAudit(db, "A", async () => {})).toBe(0); // idempotente
  });

  it("si el envío falla no marca nada como subido y se reintenta después", async () => {
    await seed();
    await expect(flushAudit(db, "A", () => Promise.reject(new Error("offline")))).rejects.toThrow("offline");
    expect(await db.audit_log.where("syncStatus").equals("pending").count()).toBe(3);
    expect(await flushAudit(db, "A", async () => {})).toBe(2);
  });
});

describe("lectura de Supabase y contador", () => {
  const remote = (id: string): AuditRow => ({
    id,
    store_id: "A",
    actor_user_id: "u9",
    entity_type: "customer",
    entity_id: "c",
    action: "delete",
    summary_json: { name: "Ana" },
    created_at: new Date(7).toISOString(),
  });

  it("fusiona como synced, sin pisar registros locales con el mismo id", async () => {
    await db.audit_log.add({ id: "r1", storeId: "A", entityType: "product", entityId: "x", action: "soft_delete", summary: {}, createdAt: 1, syncStatus: "pending" });
    expect(await mergeRemoteAudit(db, "A", [remote("r1"), remote("r2")])).toBe(1);
    expect((await db.audit_log.get("r1"))?.syncStatus).toBe("pending");
    expect(await db.audit_log.get("r2")).toMatchObject({ storeId: "A", actorUserId: "u9", entityType: "customer", action: "delete", summary: { name: "Ana" }, createdAt: 7, syncStatus: "synced" });
    expect(await mergeRemoteAudit(db, "A", [remote("r2")])).toBe(0);
  });

  it("el contador solo cuenta los pendientes de subir", async () => {
    await mergeRemoteAudit(db, "A", [remote("r2")]);
    await recordAudit(base, db);
    expect(await countPendingAudit(db)).toBe(1);
  });
});

describe("integración con las acciones", () => {
  it("archivar un producto deja un registro product/soft_delete con sus datos y el actor", async () => {
    await db.products.add({ id: "p1", name: "Arroz", price: 600, stock: 5, active: true, updatedAt: 0 });
    await archiveProduct("p1", 10, db, { actorUserId: "u1" });
    const [e] = await db.audit_log.toArray();
    expect(e).toMatchObject({
      entityType: "product",
      entityId: "p1",
      action: "soft_delete",
      actorUserId: "u1",
      createdAt: 10,
      summary: { name: "Arroz", price: 600, stock: 5 },
    });
    expect((await db.products.get("p1"))?.active).toBe(false);
  });

  it("archivar sigue funcionando aunque el registro no se pueda escribir", async () => {
    await db.products.add({ id: "p1", name: "Arroz", price: 600, stock: null, active: true, updatedAt: 0 });
    db.audit_log.add = () => Promise.reject(new Error("quota")) as never;
    await expect(archiveProduct("p1", 10, db)).resolves.toBeUndefined();
    expect((await db.products.get("p1"))?.active).toBe(false);
  });

  const pending = async () => {
    await db.customers.add({ id: "c1", name: "Ana", phone: "44010203", balance: 0, updatedAt: 0 });
    const { entry } = await db.transaction("rw", db.customers, db.ledger_entries, db.sync_queue, () =>
      appendLedgerEntry(db, { customerId: "c1", kind: "payment", amount: 700, method: "bankily", referenceCode: "ab 12" }, 1),
    );
    return entry.id;
  };

  it("rechazar un pago lo registra como payment/soft_delete con cliente, importe y referencia", async () => {
    const id = await pending();
    await setPaymentStatus(id, "rejected", { userId: "u1", reason: "wrong_ref" }, db, () => 9);
    const [e] = await db.audit_log.toArray();
    expect(e).toMatchObject({
      entityType: "payment",
      entityId: id,
      action: "soft_delete",
      actorUserId: "u1",
      summary: { customer: "Ana", amount: 700, method: "bankily", payment_ref: "AB12", outcome: "rejected", reason: "wrong_ref" },
    });
  });

  it("guarda el motivo de rechazo en el asiento e ignora motivos desconocidos", async () => {
    const id = await pending();
    await setPaymentStatus(id, "rejected", { reason: "bogus" as never }, db);
    expect((await db.ledger_entries.get(id))?.rejectReason).toBeUndefined();
    const id2 = await (async () => {
      const { entry } = await db.transaction("rw", db.customers, db.ledger_entries, db.sync_queue, () =>
        appendLedgerEntry(db, { customerId: "c1", kind: "payment", amount: 50, method: "bankily", referenceCode: "q1" }, 2),
      );
      return entry.id;
    })();
    await setPaymentStatus(id2, "rejected", { reason: "not_received" }, db);
    expect((await db.ledger_entries.get(id2))?.rejectReason).toBe("not_received");
  });

  it("verificar un pago NO genera registro de borrado", async () => {
    const id = await pending();
    await setPaymentStatus(id, "verified", {}, db);
    expect(await db.audit_log.count()).toBe(0);
  });
});
