import { normalizePaymentRef } from "../paymentRef";
import { recordAuditSafe } from "./audit";
import { enqueueCustomer, paymentUpdateQueueItem } from "./syncQueue";
import {
  entryStatus,
  getDb,
  type EntryKind,
  type LedgerPayload,
  type LocalLedgerEntry,
  type OfflineDB,
  type PayMethod,
  type PaymentStatus,
  REJECT_REASONS,
  type RejectReason,
} from "./db";

export type RecordLedgerInput = {
  customerId: string;
  kind: EntryKind;
  /** Entero positivo en MRU. */
  amount: number;
  method?: PayMethod | undefined;
  orderId?: string | undefined;
  /** Número de recibo/transacción (se normaliza al guardar). */
  referenceCode?: string | undefined;
  note?: string | undefined;
  /** Por defecto: efectivo -> verified; cualquier método digital -> pending_verification. */
  status?: PaymentStatus | undefined;
  /** Usuario con sesión (solo se guarda si el abono nace ya verificado). */
  userId?: string | undefined;
};

export type RecordLedgerErrorCode =
  | "invalid_amount"
  | "customer_not_found"
  | "method_required"
  | "duplicate_payment_ref"
  | "reference_required"
  | "entry_not_found"
  | "invalid_transition";

export class RecordLedgerError extends Error {
  constructor(readonly code: RecordLedgerErrorCode) {
    super(code);
    this.name = "RecordLedgerError";
  }
}

/** Efectivo se da por verificado (lo tienes en la mano); lo digital espera a comprobarse en la app del operador. */
export const defaultPaymentStatus = (method: PayMethod | undefined): PaymentStatus =>
  method === undefined || method === "cash" ? "verified" : "pending_verification";

/**
 * Saldo = deudas − abonos VERIFICADOS. Los pendientes de verificar y los rechazados no descuentan nada.
 */
async function computeBalance(db: OfflineDB, customerId: string): Promise<number> {
  let sum = 0;
  await db.ledger_entries
    .where("customerId")
    .equals(customerId)
    .each((e) => {
      if (e.kind === "debt") sum += e.amount;
      else if (entryStatus(e) === "verified") sum -= e.amount;
    });
  return sum;
}

/** Recalcula y guarda el saldo desde el ledger (fuente de verdad). Dentro de una transacción rw. */
export async function recomputeBalance(db: OfflineDB, customerId: string, ts: number): Promise<number> {
  const balance = await computeBalance(db, customerId);
  await db.customers.update(customerId, { balance, updatedAt: ts });
  return balance;
}

/**
 * Otro asiento NO rechazado con la misma referencia normalizada en el almacenamiento local
 * (que es el de la tienda activa: claimSyncOwner impide mezclar tiendas).
 */
export async function findDuplicatePaymentRef(db: OfflineDB, ref: string, excludeId?: string): Promise<LocalLedgerEntry | undefined> {
  if (ref === "") return undefined;
  return db.ledger_entries
    .where("referenceCode")
    .equals(ref)
    .filter((e) => e.id !== excludeId && entryStatus(e) !== "rejected")
    .first();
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

  const referenceCode = normalizePaymentRef(input.referenceCode);
  if (referenceCode && (await findDuplicatePaymentRef(db, referenceCode))) throw new RecordLedgerError("duplicate_payment_ref");

  const status: PaymentStatus = input.kind === "debt" ? "verified" : (input.status ?? defaultPaymentStatus(input.method));
  const verifiedNow = input.kind === "payment" && status !== "pending_verification" && input.method !== "cash";

  const clientTxId = crypto.randomUUID();
  const entry: LocalLedgerEntry = {
    id: crypto.randomUUID(),
    clientTxId,
    customerId: input.customerId,
    kind: input.kind,
    amount: input.amount,
    note: input.note ?? "",
    createdAt: ts,
    syncStatus: "pending",
    ...(input.kind === "payment" ? { status } : {}),
    ...(verifiedNow ? { verifiedAt: ts, ...(input.userId ? { verifiedBy: input.userId } : {}) } : {}),
    ...(input.orderId !== undefined ? { orderId: input.orderId } : {}),
    ...(input.method !== undefined ? { method: input.method } : {}),
    ...(referenceCode ? { referenceCode } : {}),
  };
  await db.ledger_entries.add(entry);

  // Recalcular desde el ledger (fuente de verdad) en vez de incrementar.
  const balance = await recomputeBalance(db, input.customerId, ts);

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
    status,
    verified_at: verifiedNow ? new Date(ts).toISOString() : null,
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

export type PaymentActionOptions = { userId?: string | undefined; /** Solo al rechazar. */ reason?: RejectReason | undefined };

/**
 * "Confirmar pago" / "Rechazar": solo desde pending_verification. Primero local (estado + saldo + cola),
 * luego el motor lo sincroniza. Confirmar descuenta el saldo; rechazar nunca lo ha descontado.
 */
export async function setPaymentStatus(
  entryId: string,
  next: Extract<PaymentStatus, "verified" | "rejected">,
  opts: PaymentActionOptions = {},
  db: OfflineDB = getDb(),
  now: () => number = Date.now,
): Promise<{ entry: LocalLedgerEntry; balance: number }> {
  const reason = next === "rejected" && opts.reason && REJECT_REASONS.includes(opts.reason) ? opts.reason : undefined;
  const result = await db.transaction("rw", db.customers, db.ledger_entries, db.sync_queue, async () => {
    const current = await db.ledger_entries.get(entryId);
    if (!current || current.kind !== "payment") throw new RecordLedgerError("entry_not_found");
    if (entryStatus(current) !== "pending_verification") throw new RecordLedgerError("invalid_transition");

    const ts = now();
    const changes = { status: next, verifiedAt: ts, ...(opts.userId ? { verifiedBy: opts.userId } : {}), ...(reason ? { rejectReason: reason } : {}) };
    await db.ledger_entries.update(entryId, changes);
    const entry: LocalLedgerEntry = { ...current, ...changes };
    const balance = await recomputeBalance(db, entry.customerId, ts);
    await db.sync_queue.add(paymentUpdateQueueItem(entry, ts));
    return { entry, balance, ts };
  });
  // Rechazar descarta el pago (baja lógica: la fila se conserva con status=rejected): queda en la auditoría.
  // Fuera de la transacción y sin lanzar: un fallo del registro no puede deshacer ni romper el rechazo.
  if (next === "rejected") {
    const customer = await db.customers.get(result.entry.customerId).catch(() => undefined);
    await recordAuditSafe(
      {
        entityType: "payment",
        entityId: result.entry.id,
        action: "soft_delete",
        actorUserId: opts.userId,
        summary: {
          customer: customer?.name ?? null,
          amount: result.entry.amount,
          method: result.entry.method ?? null,
          payment_ref: result.entry.referenceCode ?? null,
          outcome: "rejected",
          reason: reason ?? null,
        },
      },
      db,
      () => result.ts,
    );
  }
  return { entry: result.entry, balance: result.balance };
}

/**
 * Corrige la referencia de un abono AÚN pendiente de verificar (un abono ya verificado o rechazado es
 * inmutable). Aplica la misma regla de duplicados que el alta, excluyendo el propio asiento.
 */
export async function updatePaymentRef(
  entryId: string,
  rawRef: string,
  db: OfflineDB = getDb(),
  now: () => number = Date.now,
): Promise<LocalLedgerEntry> {
  return db.transaction("rw", db.ledger_entries, db.sync_queue, async () => {
    const current = await db.ledger_entries.get(entryId);
    if (!current || current.kind !== "payment") throw new RecordLedgerError("entry_not_found");
    if (entryStatus(current) !== "pending_verification") throw new RecordLedgerError("invalid_transition");

    const ref = normalizePaymentRef(rawRef);
    if (ref === "") throw new RecordLedgerError("reference_required");
    if (ref === current.referenceCode) return current;
    if (await findDuplicatePaymentRef(db, ref, entryId)) throw new RecordLedgerError("duplicate_payment_ref");

    const entry: LocalLedgerEntry = { ...current, referenceCode: ref };
    await db.ledger_entries.update(entryId, { referenceCode: ref });
    await db.sync_queue.add(paymentUpdateQueueItem(entry, now()));
    return entry;
  });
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
