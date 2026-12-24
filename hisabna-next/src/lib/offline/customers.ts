import { normalizePhone } from "../money";
import { getDb, type LocalCustomer, type OfflineDB } from "./db";
import { enqueueCustomer } from "./syncQueue";

export type CreateCustomerInput = {
  name: string;
  /** Cualquier formato (dígitos árabes, espacios, +222, 00222…). Vacío = sin teléfono. */
  phone?: string | undefined;
  notes?: string | undefined;
};

export type CreateCustomerErrorCode = "name_required" | "phone_invalid" | "phone_duplicate";

export class CreateCustomerError extends Error {
  /** En `phone_duplicate`: el cliente local que ya tiene ese teléfono. */
  constructor(
    readonly code: CreateCustomerErrorCode,
    readonly existing?: LocalCustomer,
  ) {
    super(code);
    this.name = "CreateCustomerError";
  }
}

const MAX_NAME = 80;
const MAX_NOTES = 500;

/**
 * Alta rápida: valida, comprueba duplicado por teléfono y guarda cliente + operación de sync
 * en UNA transacción local. No espera a la red: online y offline se comportan igual.
 */
export async function createCustomer(
  input: CreateCustomerInput,
  db: OfflineDB = getDb(),
  now: () => number = Date.now,
): Promise<LocalCustomer> {
  const name = input.name.trim().replace(/\s+/g, " ").slice(0, MAX_NAME);
  if (name === "") throw new CreateCustomerError("name_required");
  const rawPhone = input.phone?.trim() ?? "";
  const phone = rawPhone === "" ? "" : normalizePhone(rawPhone);
  if (phone === null) throw new CreateCustomerError("phone_invalid");
  const notes = input.notes?.trim().slice(0, MAX_NOTES) ?? "";

  return db.transaction("rw", db.customers, db.sync_queue, async () => {
    if (phone !== "") {
      const existing = await db.customers.where("phone").equals(phone).first();
      if (existing) throw new CreateCustomerError("phone_duplicate", existing);
    }
    const ts = now();
    const customer: LocalCustomer = {
      id: crypto.randomUUID(),
      name,
      phone,
      ...(notes ? { notes } : {}),
      balance: 0,
      updatedAt: ts,
    };
    await db.customers.add(customer);
    await enqueueCustomer(db, customer, ts);
    return customer;
  });
}

/** Duplicado obvio para avisar mientras se escribe (sin tocar la base de datos). */
export function findPhoneDuplicate(customers: readonly LocalCustomer[], rawPhone: string): LocalCustomer | null {
  const phone = normalizePhone(rawPhone);
  return phone === null ? null : (customers.find((c) => c.phone === phone) ?? null);
}
