import { enqueueCustomer } from "./syncQueue";
import { getDb, type EntryKind, type LedgerPayload, type LocalLedgerEntry, type OfflineDB, type PayMethod } from "./db";

export type RecordLedgerInput = {
  customerId: string;
  kind: EntryKind;
  /** Entero positivo en MRU. */
  amount: number;
  method?: PayMethod | undefined;
  orderId?: string | undefined;
  referenceCode?: string | undefined;
  note?: string | undefined;
};

export type RecordLedgerErrorCode = "invalid_amount" | "customer_not_found" | "method_required";

export class RecordLedgerError extends Error {
  constructor(readonly code: RecordLedgerErrorCode) {
    super(code);
    this.name = "RecordLedgerError";
  }
}

async function computeBalance(db: OfflineDB, customerId: string): Promise<number> {
  let sum = 0;
  await db.ledger_entries
    .where("customerId")
    .equals(customerId)
    .each((e) => {
      sum += e.kind === "debt" ? e.amount : -e.amount;
    });
  return sum;
}

/**
 * Asienta un movimiento: ledger + saldo recalculado + cola de sync.
 * Debe llamarse DENTRO de una transacción rw sobre customers, ledger_entries y sync_queue,
 * para poder componer varios asientos (cierre de pedido) de forma atómica.
 */
export async function appendLedgerEntry(
  db: OfflineDB,
  input: RecordLedgerInput,
  ts: number,
): Promise<{ entry: LocalLedgerEntry; balance: number }> {
  if (!Number.isSafeInteger(input.amount) || input.amount <= 0) throw new RecordLedgerError("invalid_amount");
  if (input.kind === "payment" && input.method === undefined) throw new RecordLedgerError("method_required");
  const customer = await db.customers.get(input.customerId);
  if (!customer) throw new RecordLedgerError("customer_not_found");

  const clientTxId = crypto.randomUUID();
  const referenceCode = input.referenceCode?.trim();
  const entry: LocalLedgerEntry = {
    id: crypto.randomUUID(),
    clientTxId,
    customerId: input.customerId,
    kind: input.kind,
    amount: input.amount,
    note: input.note ?? "",
    createdAt: ts,
    syncStatus: "pending",
    ...(input.orderId !== undefined ? { orderId: input.orderId } : {}),
    ...(input.method !== undefined ? { method: input.method } : {}),
    ...(referenceCode ? { referenceCode } : {}),
  };
  await db.ledger_entries.add(entry);

  // Recalcular desde el ledger (fuente de verdad) en vez de incrementar.
  const balance = await computeBalance(db, input.customerId);
  await db.customers.update(input.customerId, { balance, updatedAt: ts });

  const payload: LedgerPayload = {
    client_tx_id: clientTxId,
    customer_id: input.customerId,
    order_id: input.orderId ?? null,
    entry_type: input.kind,
    amount_mru: input.amount,
    payment_method: input.method ?? null,
    reference_code: referenceCode || null,
    note: entry.note,
    created_at: new Date(ts).toISOString(),
  };
  await db.sync_queue.add({
    entity: "ledger",
    entityId: entry.id,
    clientTxId,
    payload,
    status: "pending",
    attempts: 0,
    nextRetryAt: 0,
    lastError: null,
    createdAt: ts,
  });
  return { entry, balance };
}

/** Guarda un único movimiento en una transacción local. No espera a la red. */
export async function recordLedgerEntry(input: RecordLedgerInput): Promise<{ entry: LocalLedgerEntry; balance: number }> {
  const db = getDb();
  return db.transaction("rw", db.customers, db.ledger_entries, db.sync_queue, () =>
    appendLedgerEntry(db, input, Date.now()),
  );
}

/** Solo desarrollo: clientes de ejemplo para poder probar la vista sin backend. */
export async function seedDemoCustomers(): Promise<void> {
  const db = getDb();
  if ((await db.customers.count()) > 0) return;
  const now = Date.now();
  const demo = [
    ["Mohamed Salem", "22244010203"],
    ["Fatimetou Mint Ahmed", "22236112233"],
    ["Sidi Ould Baba", "22246778899"],
    ["Mariem Cheikh", "22222334455"],
    ["Ahmed Vall", "22249001122"],
  ] as const;
  const rows = demo.map(([name, phone]) => ({ id: crypto.randomUUID(), name, phone, balance: 0, updatedAt: now }));
  await db.transaction("rw", db.customers, db.sync_queue, async () => {
    await db.customers.bulkAdd(rows);
    for (const c of rows) await enqueueCustomer(db, c, now);
  });
}
