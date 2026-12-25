import { beforeEach, describe, expect, it } from "vitest";
import { normalizePaymentRef } from "../paymentRef";
import { OfflineDB } from "./db";
import { appendLedgerEntry, RecordLedgerError, setPaymentStatus, updatePaymentRef, type RecordLedgerInput } from "./ledger";
import { closeOrder, importOrder, OrderError } from "./orders";

let db: OfflineDB;
let n = 0;
const T = 1_000_000;

beforeEach(async () => {
  db = new OfflineDB(`payments-test-${n++}`);
  await db.open();
  await db.products.add({ id: "p1", name: "Arroz", price: 600, stock: null, active: true, updatedAt: 0 });
});

const lines = [{ productId: "p1", name: "Arroz", price: 600, qty: 2 }]; // 1200
async function customer(name = "Ana", phone = "44010203"): Promise<string> {
  const o = await importOrder({ buyerName: name, buyerPhone: phone, lines }, db, () => T);
  return o.customerId!;
}
const add = (input: RecordLedgerInput, ts = T) =>
  db.transaction("rw", db.customers, db.ledger_entries, db.sync_queue, () => appendLedgerEntry(db, input, ts));
const balance = async (id: string) => (await db.customers.get(id))!.balance;
const code = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;
  } catch (e) {
    if (e instanceof RecordLedgerError || e instanceof OrderError) return e.code;
    throw e;
  }
  return "ok";
};
const bank = (customerId: string, amount: number, referenceCode?: string): RecordLedgerInput => ({
  customerId,
  kind: "payment",
  amount,
  method: "bankily",
  ...(referenceCode !== undefined ? { referenceCode } : {}),
});

describe("normalizePaymentRef", () => {
  it("quita espacios, pasa a mayúsculas y unifica cifras árabes", () => {
    expect(normalizePaymentRef("  ab 12\t3 ")).toBe("AB123");
    expect(normalizePaymentRef("٠١٢٣٤")).toBe("01234");
    expect(normalizePaymentRef("۱۲۳")).toBe("123");
    expect(normalizePaymentRef("a\u200Bb\u00A0c")).toBe("ABC");
    expect(normalizePaymentRef("   ")).toBe("");
    expect(normalizePaymentRef(undefined)).toBe("");
  });
});

describe("estado del pago y saldo", () => {
  it("efectivo -> verified y descuenta; bankily -> pending_verification y NO descuenta", async () => {
    const c = await customer();
    await add({ customerId: c, kind: "debt", amount: 1000 });
    const cash = await add({ customerId: c, kind: "payment", amount: 100, method: "cash" });
    expect(cash.entry.status).toBe("verified");
    expect(cash.balance).toBe(900);

    const digital = await add(bank(c, 300, "R1"));
    expect(digital.entry.status).toBe("pending_verification");
    expect(digital.entry.verifiedAt).toBeUndefined();
    expect(digital.balance).toBe(900); // pendiente: no descuenta
  });

  it("confirmar descuenta y guarda verifiedAt/verifiedBy; rechazar no descuenta", async () => {
    const c = await customer();
    await add({ customerId: c, kind: "debt", amount: 1000 });
    const a = await add(bank(c, 300, "R1"));
    const b = await add({ ...bank(c, 200, "R2"), method: "sedad" });
    expect(a.entry.status).toBe("pending_verification");
    expect(a.balance).toBe(1000);

    const ok = await setPaymentStatus(a.entry.id, "verified", { userId: "u1" }, db, () => T + 5);
    expect(ok.balance).toBe(700);
    expect(await db.ledger_entries.get(a.entry.id)).toMatchObject({ status: "verified", verifiedAt: T + 5, verifiedBy: "u1" });

    const no = await setPaymentStatus(b.entry.id, "rejected", {}, db, () => T + 6);
    expect(no.balance).toBe(700);
    expect((await db.ledger_entries.get(b.entry.id))?.verifiedBy).toBeUndefined(); // sin sesión
  });

  it("solo se resuelve desde pending_verification (ni doble confirmación ni cambiar un rechazo)", async () => {
    const c = await customer();
    const a = await add(bank(c, 300, "R1"));
    await setPaymentStatus(a.entry.id, "verified", {}, db, () => T);
    expect(await code(setPaymentStatus(a.entry.id, "verified", {}, db))).toBe("invalid_transition");
    expect(await code(setPaymentStatus(a.entry.id, "rejected", {}, db))).toBe("invalid_transition");
    expect(await code(setPaymentStatus("nope", "verified", {}, db))).toBe("entry_not_found");
  });

  it("los asientos anteriores al antifraude (sin status) cuentan como verificados", async () => {
    const c = await customer();
    await add({ customerId: c, kind: "debt", amount: 500 });
    await db.ledger_entries.add({
      id: "legacy", clientTxId: "legacy-tx", customerId: c, kind: "payment", amount: 200, method: "bankily", note: "", createdAt: T, syncStatus: "synced",
    });
    const next = await add({ customerId: c, kind: "debt", amount: 1 }); // fuerza el recálculo
    expect(next.balance).toBe(500 + 1 - 200);
  });

  it("cada cambio de estado deja una operación en la cola con el estado completo", async () => {
    const c = await customer();
    const a = await add(bank(c, 300, "r1"));
    await setPaymentStatus(a.entry.id, "verified", {}, db, () => T + 1);
    const ops = (await db.sync_queue.toArray()).filter((q) => q.entity === "ledger_status");
    expect(ops).toHaveLength(1);
    expect(ops[0]).toMatchObject({
      entityId: a.entry.id,
      status: "pending",
      payload: { ledger_client_tx_id: a.entry.clientTxId, status: "verified", reference_code: "R1", verified_at: new Date(T + 1).toISOString() },
    });
  });
});

describe("bloqueo de payment_ref duplicado (local)", () => {
  it("bloquea la misma referencia con cualquier variante de formato y no guarda nada", async () => {
    const c = await customer();
    await add(bank(c, 300, "AB 12"));
    const entries = await db.ledger_entries.count();
    const queued = await db.sync_queue.where("entity").equals("ledger").count();
    for (const dup of ["ab12", " AB12 ", "a b 1 2"]) {
      expect(await code(add({ ...bank(c, 50, dup), method: "masrvi" }))).toBe("duplicate_payment_ref");
    }
    expect(await db.ledger_entries.count()).toBe(entries);
    expect(await db.sync_queue.where("entity").equals("ledger").count()).toBe(queued);
  });

  it("sin referencia no se aplica la regla (varios pagos sin número conviven)", async () => {
    const c = await customer();
    await add(bank(c, 10));
    await add(bank(c, 10, "   "));
    expect(await db.ledger_entries.count()).toBe(2);
  });

  it("una referencia RECHAZADA queda libre; la verificada o pendiente sigue ocupada", async () => {
    const c = await customer();
    const a = await add(bank(c, 300, "R1"));
    expect(await code(add(bank(c, 300, "R1")))).toBe("duplicate_payment_ref"); // pendiente
    await setPaymentStatus(a.entry.id, "verified", {}, db);
    expect(await code(add(bank(c, 300, "R1")))).toBe("duplicate_payment_ref"); // verificada

    const b = await add(bank(c, 100, "R2"));
    await setPaymentStatus(b.entry.id, "rejected", {}, db);
    expect(await code(add(bank(c, 100, "R2")))).toBe("ok"); // rechazada: libre
  });

  it("aplica entre clientes distintos de la misma tienda", async () => {
    const c1 = await customer();
    const c2 = await customer("Beto", "44020304");
    await add(bank(c1, 100, "SAME"));
    expect(await code(add(bank(c2, 100, "same")))).toBe("duplicate_payment_ref");
  });

  it("editar la referencia: misma regla, excluye el propio asiento y solo mientras está pendiente", async () => {
    const c = await customer();
    const a = await add(bank(c, 100, "R1"));
    const b = await add(bank(c, 100, "R2"));

    expect(await code(updatePaymentRef(b.entry.id, " r1 ", db))).toBe("duplicate_payment_ref");
    expect((await db.ledger_entries.get(b.entry.id))?.referenceCode).toBe("R2"); // intacto
    expect((await updatePaymentRef(b.entry.id, "r2", db)).referenceCode).toBe("R2"); // la propia no cuenta
    expect(await code(updatePaymentRef(b.entry.id, "   ", db))).toBe("reference_required");

    const fixed = await updatePaymentRef(a.entry.id, "r9 9", db, () => T + 1);
    expect(fixed.referenceCode).toBe("R99");
    const ops = (await db.sync_queue.toArray()).filter((q) => q.entity === "ledger_status");
    expect(ops).toHaveLength(1); // el no-op de b no encola nada
    expect(ops[0]).toMatchObject({ payload: { status: "pending_verification", reference_code: "R99" } });

    await setPaymentStatus(a.entry.id, "verified", {}, db);
    expect(await code(updatePaymentRef(a.entry.id, "ZZ", db))).toBe("invalid_transition");
  });
});

describe("cierre de pedido con abono digital", () => {
  it("referencia duplicada: error claro y NO se guarda ni la deuda (cierre atómico)", async () => {
    const c = await customer();
    await add(bank(c, 100, "R1"));
    const o = await importOrder({ buyerName: "Ana", buyerPhone: "44010203", lines, sourceId: "m2" }, db, () => T);
    const entriesBefore = await db.ledger_entries.count();

    expect(await code(closeOrder({ orderId: o.id, settlement: "partial", partialPaid: 500, method: "bankily", reference: "r1" }, db, () => T))).toBe(
      "duplicate_payment_ref",
    );
    expect(await db.ledger_entries.count()).toBe(entriesBefore);
    expect((await db.orders.get(o.id))?.closedAt).toBeUndefined();
  });

  it("abono parcial digital sin duplicado queda pendiente y el saldo no baja hasta confirmar", async () => {
    const o = await importOrder({ buyerName: "Ana", buyerPhone: "44010203", lines }, db, () => T);
    await closeOrder({ orderId: o.id, settlement: "partial", partialPaid: 500, method: "bankily", reference: "r5" }, db, () => T);
    expect(await balance(o.customerId!)).toBe(1200);
    const pay = (await db.ledger_entries.toArray()).find((e) => e.kind === "payment")!;
    expect(pay).toMatchObject({ status: "pending_verification", referenceCode: "R5" });
    await setPaymentStatus(pay.id, "verified", {}, db);
    expect(await balance(o.customerId!)).toBe(700);
  });
});
