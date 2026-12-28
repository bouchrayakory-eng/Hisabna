import {
  getDb,
  type CustomerPayload,
  type LedgerPayload,
  type OfflineDB,
  type OrderPayload,
  type ProductPayload,
  type StockPayload,
  type PaymentUpdatePayload,
  type SyncEntity,
  type SyncQueueItem,
} from "./db";
import { recomputeBalance } from "./ledger";
import { mergeRemote, PULL_AT_KEY, PULL_ERROR_KEY, type RemoteData } from "./pull";

/** Motivo de rechazo del servidor cuando el número de recibo ya existe en la tienda (índice único parcial). */
export const DUPLICATE_PAYMENT_REF = "duplicate_payment_ref";

/** Resultado por elemento devuelto por el servidor (mismo contrato en los tres RPC). */
export type ItemResult = {
  clientTxId: string;
  status: "inserted" | "updated" | "duplicate" | "rejected";
  reason?: string | null;
  /** Id del servidor (clientes y pedidos); necesario para referenciarlos después. */
  serverId?: string | null;
};

/**
 * Transporte. Debe LANZAR ante fallos transitorios (HTTP 5xx, red, timeout) y devolver
 * `rejected` solo cuando el servidor rechaza el elemento de forma definitiva.
 */
export interface SyncTransport {
  /** Catálogo: instantánea por producto, "gana el último cambio" en el servidor. */
  products(batch: ProductPayload[]): Promise<ItemResult[]>;
  /** Movimientos de stock (deltas): el servidor los suma, idempotente por client_tx_id. */
  stock(batch: StockPayload[]): Promise<ItemResult[]>;
  customers(batch: CustomerPayload[]): Promise<ItemResult[]>;
  orders(batch: OrderPayload[]): Promise<ItemResult[]>;
  ledger(batch: LedgerPayload[]): Promise<ItemResult[]>;
  /** Confirmar / rechazar / corregir referencia de abonos ya enviados. */
  paymentUpdates(batch: PaymentUpdatePayload[]): Promise<ItemResult[]>;
  /**
   * Descarga lo que hay en el servidor para la tienda activa (clientes, pedidos, asientos). Es lo que hace que
   * lo creado en OTRO dispositivo aparezca aquí. Opcional: sin ella la sincronización es solo de subida.
   */
  pull?(): Promise<RemoteData>;
}

export type EntityReport = { synced: number; retry: number; conflict: number; blocked: number };
export type SyncReport = { skipped: boolean } & Record<SyncEntity, EntityReport>;

/** Orden estricto de dependencias: un cliente existe en el servidor antes que sus pedidos y asientos. */
export const SYNC_ORDER: readonly SyncEntity[] = ["product", "stock", "customer", "order", "ledger", "ledger_status"];

const emptyEntity = (): EntityReport => ({ synced: 0, retry: 0, conflict: 0, blocked: 0 });
const emptyReport = (skipped = false): SyncReport => ({
  skipped,
  product: emptyEntity(),
  stock: emptyEntity(),
  customer: emptyEntity(),
  order: emptyEntity(),
  ledger: emptyEntity(),
  ledger_status: emptyEntity(),
});

/** Espera tras el intento n (n ≥ 1): base · 2^(n−1), con tope. */
export function backoffDelay(attempts: number, baseMs = 2_000, maxMs = 5 * 60_000): number {
  return Math.min(maxMs, baseMs * 2 ** Math.max(0, attempts - 1));
}

export type SyncEngineOptions = {
  transport: SyncTransport;
  /** Perezoso: no se toca IndexedDB hasta el primer sync (seguro en SSR). */
  db?: OfflineDB;
  now?: () => number;
  batchSize?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Los sincronizados se purgan pasado este tiempo. */
  keepSyncedMs?: number;
  /** Cada cuánto se sincroniza mientras la app está visible y con red (descarga de lo hecho en otros dispositivos). */
  pollMs?: number;
};

export type SyncEngine = {
  /** Un solo sync activo: si ya hay uno en curso devuelve esa misma promesa. */
  syncNow(): Promise<SyncReport>;
  isRunning(): boolean;
  subscribe(cb: (running: boolean) => void): () => void;
  /** Dispara en `online`, `visibilitychange` y al vencer el siguiente reintento. Devuelve la limpieza. */
  start(): () => void;
};

type Dep = { kind: "ok"; serverId: string } | { kind: "blocked" } | { kind: "conflict"; reason: string };

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

export function createSyncEngine(opts: SyncEngineOptions): SyncEngine {
  const now = opts.now ?? Date.now;
  const batchSize = opts.batchSize ?? 50;
  const baseDelay = opts.baseDelayMs ?? 2_000;
  const maxDelay = opts.maxDelayMs ?? 5 * 60_000;
  const keepSyncedMs = opts.keepSyncedMs ?? 7 * 24 * 3_600_000;
  const pollMs = opts.pollMs ?? 60_000;
  const db = () => opts.db ?? getDb();
  const listeners = new Set<(running: boolean) => void>();
  let inflight: Promise<SyncReport> | null = null;

  const setRunning = (r: boolean) => listeners.forEach((l) => l(r));

  // ---- dependencias -------------------------------------------------------

  async function dependency(entity: "customer" | "order" | "product", localId: string): Promise<Dep> {
    const d = db();
    const row = entity === "customer" ? await d.customers.get(localId) : entity === "order" ? await d.orders.get(localId) : await d.products.get(localId);
    if (!row) return { kind: "conflict", reason: `${entity}_missing_locally` };
    if (row.serverId) return { kind: "ok", serverId: row.serverId };
    const ops = await d.sync_queue.where("[entity+entityId]").equals([entity, localId]).toArray();
    if (ops.length === 0) return { kind: "conflict", reason: `${entity}_not_queued` };
    if (ops.some((o) => o.status === "conflict")) return { kind: "conflict", reason: `${entity}_conflict` };
    return { kind: "blocked" }; // pendiente o reintentando: se resolverá en un sync posterior
  }

  type Ready = { item: SyncQueueItem; wire: ProductPayload | StockPayload | CustomerPayload | OrderPayload | LedgerPayload | PaymentUpdatePayload };
  type Resolution = ({ kind: "ready" } & Ready) | { kind: "blocked" } | { kind: "conflict"; reason: string };

  async function resolve(item: SyncQueueItem): Promise<Resolution> {
    if (item.entity === "customer" || item.entity === "product") return { kind: "ready", item, wire: item.payload };

    if (item.entity === "stock") {
      // El producto debe existir ya en el servidor (lo crea la instantánea, que se envía antes).
      const prod = await dependency("product", item.entityId);
      return prod.kind === "ok" ? { kind: "ready", item, wire: item.payload } : prod;
    }

    if (item.entity === "ledger_status") {
      // El abono debe existir ya en el servidor: se envía solo cuando su asiento está sincronizado.
      const d = db();
      const entry = await d.ledger_entries.get(item.entityId);
      if (!entry) return { kind: "conflict", reason: "ledger_missing_locally" };
      if (entry.syncStatus === "synced") return { kind: "ready", item, wire: item.payload };
      const ops = await d.sync_queue.where("[entity+entityId]").equals(["ledger", item.entityId]).toArray();
      if (ops.length === 0) return { kind: "conflict", reason: "ledger_not_queued" };
      if (ops.some((o) => o.status === "conflict")) return { kind: "conflict", reason: "ledger_conflict" };
      return { kind: "blocked" };
    }

    const cust = item.payload.customer_id === null ? null : await dependency("customer", item.payload.customer_id);
    if (cust && cust.kind !== "ok") return cust;
    const customerId = cust ? cust.serverId : null;

    if (item.entity === "order") {
      return { kind: "ready", item, wire: { ...item.payload, customer_id: customerId } };
    }
    // ledger: customer_id es obligatorio y order_id opcional
    if (customerId === null) return { kind: "conflict", reason: "customer_missing" };
    let orderId: string | null = null;
    if (item.payload.order_id !== null) {
      const ord = await dependency("order", item.payload.order_id);
      if (ord.kind !== "ok") return ord;
      orderId = ord.serverId;
    }
    return { kind: "ready", item, wire: { ...item.payload, customer_id: customerId, order_id: orderId } };
  }

  // ---- transiciones de estado --------------------------------------------

  async function markConflict(item: SyncQueueItem, reason: string): Promise<void> {
    const d = db();
    await d.transaction("rw", d.sync_queue, d.ledger_entries, d.customers, async () => {
      if (item.entity === "ledger" && reason === DUPLICATE_PAYMENT_REF) {
        // Otro abono ya usa ese recibo en el servidor: reintentar sería un bucle inútil. El abono se
        // rechaza LOCALMENTE (deja de descontar saldo), se conserva para auditoría con el motivo y se
        // abandonan sus operaciones pendientes. La UI lo muestra como "Rechazado" + aviso.
        const entry = await d.ledger_entries.get(item.entityId);
        if (entry) {
          const ts = now();
          await d.ledger_entries.update(entry.id, { status: "rejected", verifiedAt: ts, syncStatus: "needs_review", syncError: reason });
          await recomputeBalance(d, entry.customerId, ts);
        }
        await d.sync_queue.where("[entity+entityId]").equals(["ledger_status", item.entityId]).delete();
        await d.sync_queue.delete(item.seq!);
        return;
      }
      await d.sync_queue.update(item.seq!, { status: "conflict", lastError: reason });
      if (item.entity === "ledger") await d.ledger_entries.update(item.entityId, { syncStatus: "needs_review" });
      // Un cambio de estado/referencia rechazado (p. ej. nueva referencia duplicada): visible junto al abono.
      if (item.entity === "ledger_status") await d.ledger_entries.update(item.entityId, { syncError: reason });
    });
  }

  async function markRetry(items: SyncQueueItem[], error: string): Promise<void> {
    const d = db();
    const t = now();
    await d.transaction("rw", d.sync_queue, async () => {
      for (const it of items) {
        const attempts = it.attempts + 1;
        await d.sync_queue.update(it.seq!, {
          status: "pending",
          attempts,
          nextRetryAt: t + backoffDelay(attempts, baseDelay, maxDelay),
          lastError: error,
        });
      }
    });
  }

  async function markSynced(item: SyncQueueItem, serverId: string | null): Promise<void> {
    const d = db();
    await d.transaction("rw", d.sync_queue, d.products, d.customers, d.orders, d.ledger_entries, async () => {
      if (item.entity === "product" && serverId) await d.products.update(item.entityId, { serverId });
      if (item.entity === "customer" && serverId) await d.customers.update(item.entityId, { serverId });
      if (item.entity === "order" && serverId) await d.orders.update(item.entityId, { serverId });
      if (item.entity === "ledger") await d.ledger_entries.update(item.entityId, { syncStatus: "synced" });
      await d.sync_queue.update(item.seq!, { status: "synced", lastError: null });
    });
  }

  function send(entity: SyncEntity, wire: Ready["wire"][]): Promise<ItemResult[]> {
    const t = opts.transport;
    if (entity === "stock") return t.stock(wire as StockPayload[]);
    if (entity === "product") return t.products(wire as ProductPayload[]);
    if (entity === "customer") return t.customers(wire as CustomerPayload[]);
    if (entity === "order") return t.orders(wire as OrderPayload[]);
    if (entity === "ledger_status") return t.paymentUpdates(wire as PaymentUpdatePayload[]);
    return t.ledger(wire as LedgerPayload[]);
  }

  // ---- flush por entidad --------------------------------------------------

  async function flush(entity: SyncEntity): Promise<EntityReport> {
    const d = db();
    const rep = emptyEntity();
    const seen = new Set<number>(); // evita volver a tomar bloqueados/fallidos dentro de esta pasada

    for (;;) {
      const t = now();
      const due = await d.sync_queue
        .where("[entity+status]")
        .equals([entity, "pending"])
        .filter((i) => i.nextRetryAt <= t && !seen.has(i.seq!))
        .limit(batchSize)
        .toArray();
      if (due.length === 0) break;

      const ready: Ready[] = [];
      for (const item of due) {
        seen.add(item.seq!);
        const r = await resolve(item);
        if (r.kind === "ready") ready.push(r);
        else if (r.kind === "blocked") rep.blocked++;
        else {
          await markConflict(item, r.reason);
          rep.conflict++;
        }
      }
      if (ready.length === 0) continue;

      await d.sync_queue.bulkUpdate(ready.map((r) => ({ key: r.item.seq!, changes: { status: "syncing" as const } })));

      let results: ItemResult[];
      try {
        results = await send(entity, ready.map((r) => r.wire));
      } catch (e) {
        // Fallo transitorio (500, red, timeout): reintento con backoff. Es seguro: el servidor es idempotente.
        await markRetry(ready.map((r) => r.item), errorMessage(e));
        rep.retry += ready.length;
        break; // no insistir con esta entidad en esta pasada; las demás siguen
      }

      const byId = new Map(results.map((r) => [r.clientTxId, r]));
      for (const { item } of ready) {
        const r = byId.get(item.clientTxId);
        if (!r) {
          await markRetry([item], "missing_result");
          rep.retry++;
        } else if (r.status === "rejected") {
          await markConflict(item, r.reason ?? "rejected");
          rep.conflict++;
        } else if ((item.entity === "customer" || item.entity === "order" || item.entity === "product") && !r.serverId) {
          await markRetry([item], "missing_server_id");
          rep.retry++;
        } else {
          await markSynced(item, r.serverId ?? null);
          rep.synced++;
        }
      }
    }
    return rep;
  }

  // ---- descarga -----------------------------------------------------------

  /**
   * Tras subir lo propio, baja lo del servidor. Un fallo NUNCA es silencioso: el mensaje exacto queda en
   * `settings.syncPullError` (la barra de estado lo muestra) hasta la siguiente descarga correcta. No afecta a la cola.
   */
  async function pullRemote(): Promise<void> {
    const pull = opts.transport.pull;
    if (!pull) return;
    const d = db();
    try {
      const data = await pull.call(opts.transport);
      if ((await mergeRemote(d, data, now)).skipped) throw new Error("store_mismatch: los datos locales pertenecen a otra tienda");
      await d.settings.put({ key: PULL_AT_KEY, value: String(now()) });
      // Descarga parcial (p. ej. falta el SQL de productos): lo demás se fusionó, y el aviso queda visible.
      if (data.warnings && data.warnings.length > 0) await d.settings.put({ key: PULL_ERROR_KEY, value: data.warnings.join(" | ") });
      else await d.settings.delete(PULL_ERROR_KEY);
    } catch (e) {
      await d.settings.put({ key: PULL_ERROR_KEY, value: errorMessage(e) }).catch(() => {});
    }
  }

  // ---- ejecución ----------------------------------------------------------

  async function run(): Promise<SyncReport> {
    const d = db();
    // Con el lock en mano, cualquier 'syncing' es de una ejecución interrumpida: reintentable (idempotente).
    await d.sync_queue.where("status").equals("syncing").modify({ status: "pending" });
    const report = emptyReport();
    for (const entity of SYNC_ORDER) report[entity] = await flush(entity);
    await d.sync_queue
      .where("status")
      .equals("synced")
      .filter((i) => i.createdAt < now() - keepSyncedMs)
      .delete();
    await pullRemote(); // después de subir: así lo propio ya tiene serverId y no se duplica al enlazar
    return report;
  }

  /** Lock entre pestañas (Web Locks) cuando existe; si no, solo el lock en memoria. */
  async function withTabLock(): Promise<SyncReport> {
    const locks = typeof navigator !== "undefined" ? navigator.locks : undefined;
    if (!locks) return run();
    const result = await locks.request("hisabna-sync", { ifAvailable: true }, (lock) => (lock ? run() : null));
    return result ?? emptyReport(true);
  }

  function syncNow(): Promise<SyncReport> {
    if (inflight) return inflight;
    setRunning(true);
    inflight = withTabLock().finally(() => {
      inflight = null;
      setRunning(false);
    });
    return inflight;
  }

  function start(): () => void {
    if (typeof window === "undefined") return () => {};
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stopped = false;

    const armRetryTimer = async () => {
      clearTimeout(timer);
      if (stopped) return;
      const pending = await db().sync_queue.where("status").equals("pending").toArray();
      const next = Math.min(...pending.map((p) => p.nextRetryAt).filter((n) => n > now()));
      if (Number.isFinite(next)) timer = setTimeout(trigger, Math.max(1_000, next - now()));
    };
    const trigger = () => {
      if (stopped || !navigator.onLine) return;
      void syncNow()
        .then(armRetryTimer)
        .catch(() => {});
    };
    const onVisible = () => {
      if (document.visibilityState === "visible") trigger();
    };

    window.addEventListener("online", trigger);
    document.addEventListener("visibilitychange", onVisible);
    // Sondeo: un ordenador que se queda abierto también ve lo que se crea en el móvil.
    const poll = pollMs > 0 ? setInterval(() => document.visibilityState === "visible" && trigger(), pollMs) : undefined;
    trigger();
    return () => {
      stopped = true;
      clearTimeout(timer);
      clearInterval(poll);
      window.removeEventListener("online", trigger);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }

  return {
    syncNow,
    isRunning: () => inflight !== null,
    subscribe: (cb) => {
      listeners.add(cb);
      return () => listeners.delete(cb);
    },
    start,
  };
}

/** Motivos de conflicto que solo significan "mi referencia está en conflicto/ausente" (no un rechazo propio). */
const DEPENDENCY_REASONS = new Set([
  "product_conflict",
  "product_missing_locally",
  "product_not_queued",
  "customer_conflict",
  "order_conflict",
  "customer_missing",
  "customer_missing_locally",
  "order_missing_locally",
  "customer_not_queued",
  "order_not_queued",
  "ledger_conflict",
  "ledger_missing_locally",
  "ledger_not_queued",
]);

/**
 * Devuelve los conflictos a la cola (p. ej. tras corregir el dato o la referencia). No borra nada local.
 * Cadena cliente -> pedido -> ledger: al reencolar una entidad también se reencolan los dependientes
 * posteriores que quedaron en conflicto SOLO por esa referencia; si no, se quedarían bloqueados para siempre.
 */
export async function requeueConflicts(db: OfflineDB, entity?: SyncEntity): Promise<number> {
  return db.transaction("rw", db.sync_queue, db.ledger_entries, async () => {    const from = entity ? SYNC_ORDER.indexOf(entity) : 0;
    const items = (await db.sync_queue.where("status").equals("conflict").toArray()).filter(
      (i) => !entity || i.entity === entity || (SYNC_ORDER.indexOf(i.entity) > from && DEPENDENCY_REASONS.has(i.lastError ?? "")),
    );
    for (const it of items) {
      await db.sync_queue.update(it.seq!, { status: "pending", attempts: 0, nextRetryAt: 0, lastError: null });
      if (it.entity === "ledger") await db.ledger_entries.update(it.entityId, { syncStatus: "pending" });
      if (it.entity === "ledger_status") await db.ledger_entries.update(it.entityId, { syncError: undefined });
    }
    return items.length;
  });
}
