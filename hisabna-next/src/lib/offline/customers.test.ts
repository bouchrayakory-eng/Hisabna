import { beforeEach, describe, expect, it } from "vitest";
import { OfflineDB } from "./db";
import { createCustomer, CreateCustomerError, findPhoneDuplicate } from "./customers";

let db: OfflineDB;
let n = 0;

beforeEach(async () => {
  db = new OfflineDB(`customers-test-${n++}`);
  await db.open();
});

async function codeOf(p: Promise<unknown>): Promise<string> {
  try {
    await p;
  } catch (e) {
    if (e instanceof CreateCustomerError) return e.code;
    throw e;
  }
  return "ok";
}

describe("createCustomer", () => {
  it("guarda cliente y operación de sync en el mismo commit, con teléfono normalizado", async () => {
    const c = await createCustomer({ name: "  Mohamed   Salem ", phone: "44 01 02 03", notes: " buen pagador " }, db);
    expect(c.name).toBe("Mohamed Salem");
    expect(c.phone).toBe("22244010203");
    expect(c.notes).toBe("buen pagador");
    expect(await db.customers.get(c.id)).toEqual(c);

    const q = await db.sync_queue.toArray();
    expect(q).toHaveLength(1);
    expect(q[0]).toMatchObject({ entity: "customer", entityId: c.id, status: "pending" });
    expect(q[0]!.payload).toMatchObject({ client_customer_id: c.id, name: "Mohamed Salem", phone: "22244010203", notes: "buen pagador" });
  });

  it("acepta dígitos árabes y prefijos +222 / 00222", async () => {
    const a = await createCustomer({ name: "A", phone: "٤٤ ٠١ ٠٢ ٠٣" }, db);
    expect(a.phone).toBe("22244010203");
    expect(await codeOf(createCustomer({ name: "B", phone: "+222 44010203" }, db))).toBe("phone_duplicate");
    expect(await codeOf(createCustomer({ name: "C", phone: "00222 44010203" }, db))).toBe("phone_duplicate");
  });

  it("el teléfono es opcional; sin teléfono no hay duplicado entre clientes", async () => {
    const a = await createCustomer({ name: "A" }, db);
    const b = await createCustomer({ name: "B", phone: "  " }, db);
    expect(a.phone).toBe("");
    expect(b.phone).toBe("");
    expect(a.notes).toBeUndefined();
    const payload = (await db.sync_queue.toArray())[0]!.payload;
    expect("notes" in payload).toBe(false);
  });

  it("valida nombre obligatorio y teléfono plausible, sin escribir nada", async () => {
    expect(await codeOf(createCustomer({ name: "   " }, db))).toBe("name_required");
    expect(await codeOf(createCustomer({ name: "A", phone: "123" }, db))).toBe("phone_invalid");
    expect(await db.customers.count()).toBe(0);
    expect(await db.sync_queue.count()).toBe(0);
  });

  it("rechaza el teléfono duplicado devolviendo el cliente existente y sin encolar", async () => {
    const first = await createCustomer({ name: "A", phone: "44010203" }, db);
    try {
      await createCustomer({ name: "Otro", phone: "22244010203" }, db);
      expect.unreachable();
    } catch (e) {
      expect((e as CreateCustomerError).code).toBe("phone_duplicate");
      expect((e as CreateCustomerError).existing?.id).toBe(first.id);
    }
    expect(await db.customers.count()).toBe(1);
    expect(await db.sync_queue.count()).toBe(1);
  });
});

describe("findPhoneDuplicate", () => {
  it("detecta duplicados normalizando y no avisa con teléfono incompleto", async () => {
    const c = await createCustomer({ name: "A", phone: "44010203" }, db);
    expect(findPhoneDuplicate([c], "0022244010203")?.id).toBe(c.id);
    expect(findPhoneDuplicate([c], "4401")).toBeNull();
    expect(findPhoneDuplicate([c], "")).toBeNull();
  });
});
