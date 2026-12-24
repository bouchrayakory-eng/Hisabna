import { db as defaultDb, onQueueChanged, type LedgerPayload, type OfflineDB, type SyncQueueItem } from './db';

export type SyncOutcome = 'inserted' | 'duplicate' | 'rejected' | 'conflict';

export interface SyncResult {
  clientTxId: string;
  status: SyncOutcome;
  reason?: string | null;
}

/**
 * Envía un lote al servidor. Debe LANZAR si falla la red/servidor (se reintenta
 * con backoff) y devolver un resultado por cada `client_tx_id` si el lote llegó.
 */
export type SyncTransport = (batch: readonly LedgerPayload[]) => Promise<SyncResult[]>;

export interface SyncState {
  /** Hay un envío en curso en esta pestaña. */
  syncing: boolean;
  online: boolean;
  lastError: string | null;
  lastSyncAt: number | null;
  /** Próximo reintento programado (backoff), si lo hay. */
  nextRetryAt: number | null;
}

export interface SyncEngineOptions {
  transport: SyncTransport;
  database?: OfflineDB;
  batchSize?: number;
  /** Primer reintento; luego ×2 por intento. */
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Tras este tiempo un ítem 'sending' huérfano (pestaña cerrada) vuelve a 'pending'. */
  leaseMs?: number;
  lockName?: string;
  now?: () => number;
  random?: () => number;
}

export interface SyncEngine {
  /** Registra listeners (online/visibilitychange/cola) y lanza una pasada. Devuelve stop(). */
  start(): () => void;
  /** Fuerza una pasada; si ya hay una en curso, se encadena otra al terminar. */
  syncNow(): Promise<void>;
  getState(): SyncState;
  subscribe(cb: () => void): () => void;
}

/** Backoff exponencial con jitter ("equal jitter"): mitad fija + mitad aleatoria. */
export function backoffDelay(attempt: number, base: number, max: number, random: () => number): number {
  const exp = Math.min(max, base * 2 ** Math.max(0, attempt - 1));
  return Math.round(exp / 2 + random() * (exp / 2));
}

const isOnline = (): boolean => typeof navigator === 'undefined' || navigator.onLine !== false;

export function createSyncEngine(opts: SyncEngineOptions): SyncEngine {
  const {
    transport,
    database = defaultDb,
    batchSize = 50,
    baseDelayMs = 1_000,
    maxDelayMs = 5 * 60_000,
    leaseMs = 60_000,
    lockName = 'hisabna-sync',
    now = Date.now,
    random = Math.random,
  } = opts;

  let state: SyncState = { syncing: false, online: isOnline(), lastError: null, lastSyncAt: null, nextRetryAt: null };
  const subs = new Set<() => void>();
  const setState = (patch: Partial<SyncState>): void => {
    state = { ...state, ...patch };
    for (const cb of subs) cb();
  };

  let started = false;
  let inFlight: Promise<void> | null = null; // bloqueo anti-doble envío (misma pestaña)
  let dirty = false; // llegó un disparo mientras se enviaba
  let timer: ReturnType<typeof setTimeout> | undefined;

  const clearTimer = (): void => {
    if (timer !== undefined) clearTimeout(timer);
    timer = undefined;
  };
  const armTimer = (delay: number): void => {
    clearTimer();
    if (!started) return;
    setState({ nextRetryAt: now() + delay });
    timer = setTimeout(() => { void syncNow(); }, delay);
  };

  /** Reclama atómicamente los ítems vencidos: 'pending' → 'sending'. */
  async function claim(): Promise<SyncQueueItem[]> {
    const t = now();
    return database.transaction('rw', database.sync_queue, async () => {
      await database.sync_queue
        .where('status').equals('sending')
        .and((i) => (i.sendingAt ?? 0) <= t - leaseMs)
        .modify({ status: 'pending' });
      const due = await database.sync_queue
        .where('status').equals('pending')
        .and((i) => i.nextAttemptAt <= t)
        .sortBy('seq');
      const batch = due.slice(0, batchSize);
      await Promise.all(batch.map((i) => database.sync_queue.update(i.seq!, { status: 'sending', sendingAt: t })));
      return batch;
    });
  }

  /** Fallo de transporte: vuelve a 'pending' con backoff. */
  async function release(batch: SyncQueueItem[], message: string, penalize: boolean): Promise<void> {
    const t = now();
    await database.transaction('rw', database.sync_queue, async () => {
      for (const item of batch) {
        const attempts = item.attempts + (penalize ? 1 : 0);
        await database.sync_queue.update(item.seq!, {
          status: 'pending',
          attempts,
          lastError: message,
          nextAttemptAt: penalize ? t + backoffDelay(attempts, baseDelayMs, maxDelayMs, random) : 0,
        });
      }
    });
  }

  async function applyResults(batch: SyncQueueItem[], results: SyncResult[]): Promise<void> {
    const byTx = new Map(results.map((r) => [r.clientTxId, r]));
    const t = now();
    await database.transaction('rw', database.sync_queue, database.ledger_entries, async () => {
      for (const item of batch) {
        const r = byTx.get(item.clientTxId);
        if (!r) { // el servidor no respondió por este ítem: reintento con backoff
          const attempts = item.attempts + 1;
          await database.sync_queue.update(item.seq!, {
            status: 'pending', attempts, lastError: 'missing_result',
            nextAttemptAt: t + backoffDelay(attempts, baseDelayMs, maxDelayMs, random),
          });
          continue;
        }
        if (r.status === 'inserted' || r.status === 'duplicate') {
          await database.sync_queue.delete(item.seq!);
          await database.ledger_entries.update(item.entryId, { syncStatus: 'synced' });
        } else {
          // 'conflict' (versión/saldo) o 'rejected': no reintentar solo, requiere revisión humana.
          const reason = r.reason ?? r.status;
          await database.sync_queue.update(item.seq!, { status: 'needs_review', lastError: reason });
          await database.ledger_entries.update(item.entryId, { syncStatus: 'needs_review', reviewReason: reason });
        }
      }
    });
  }

  /** Devuelve false si hay que parar de drenar (fallo → backoff). */
  async function sendBatch(batch: SyncQueueItem[]): Promise<boolean> {
    let results: SyncResult[];
    try {
      results = await transport(batch.map((i) => i.payload));
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      const offline = !isOnline();
      await release(batch, message, !offline); // sin conexión no se penaliza: espera al evento 'online'
      setState({ lastError: message, online: !offline });
      return false;
    }
    await applyResults(batch, results);
    setState({ lastError: null, lastSyncAt: now() });
    return true;
  }

  async function drain(): Promise<void> {
    for (;;) {
      if (!isOnline()) { setState({ online: false }); return; }
      setState({ online: true });
      const batch = await claim();
      if (batch.length === 0) return;
      if (!(await sendBatch(batch))) return;
    }
  }

  async function scheduleNext(): Promise<void> {
    const next = await database.sync_queue.where('status').equals('pending').sortBy('nextAttemptAt');
    const first = next[0];
    if (first === undefined) { clearTimer(); setState({ nextRetryAt: null }); return; }
    if (!isOnline()) return; // lo despertará el evento 'online'
    armTimer(Math.max(0, first.nextAttemptAt - now()));
  }

  /** Una pasada completa bajo el lock entre pestañas (Web Locks) si está disponible. */
  async function pass(): Promise<void> {
    const body = async (): Promise<void> => {
      do {
        dirty = false;
        await drain();
      } while (dirty && isOnline());
      await scheduleNext();
    };
    const locks = typeof navigator !== 'undefined' ? navigator.locks : undefined;
    if (!locks) return body();
    let granted = false;
    await locks.request(lockName, { ifAvailable: true }, async (lock) => {
      if (!lock) return; // otra pestaña está sincronizando
      granted = true;
      await body();
    });
    if (!granted) armTimer(baseDelayMs); // reintenta por si la otra pestaña se cierra
  }

  function syncNow(): Promise<void> {
    if (inFlight) { dirty = true; return inFlight; }
    clearTimer();
    setState({ syncing: true, nextRetryAt: null });
    inFlight = pass()
      .catch((err: unknown) => setState({ lastError: err instanceof Error ? err.message : String(err) }))
      .finally(() => { inFlight = null; setState({ syncing: false }); });
    return inFlight;
  }

  function start(): () => void {
    if (started) return () => undefined;
    started = true;
    const trigger = (): void => { void syncNow(); };
    const onOnline = (): void => { setState({ online: true }); trigger(); };
    const onOffline = (): void => setState({ online: false });
    const onVisible = (): void => { if (document.visibilityState === 'visible') trigger(); };

    const hasWindow = typeof window !== 'undefined';
    if (hasWindow) {
      window.addEventListener('online', onOnline);
      window.addEventListener('offline', onOffline);
      document.addEventListener('visibilitychange', onVisible);
    }
    const offQueue = onQueueChanged(trigger);
    trigger();

    return () => {
      started = false;
      clearTimer();
      offQueue();
      if (hasWindow) {
        window.removeEventListener('online', onOnline);
        window.removeEventListener('offline', onOffline);
        document.removeEventListener('visibilitychange', onVisible);
      }
    };
  }

  return {
    start,
    syncNow,
    getState: () => state,
    subscribe: (cb) => { subs.add(cb); return () => subs.delete(cb); },
  };
}

// ---------------------------------------------------------------------------
// Transporte para el RPC `sync_ledger_batch` de supabase/schema.sql
// ---------------------------------------------------------------------------

export interface RpcClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

/** Motivos del servidor que significan "el estado cambió" y no "el dato es inválido". */
const CONFLICT_REASONS = new Set(['version_conflict', 'balance_conflict']);

/**
 * Rechaza si la promesa no resuelve a tiempo. No cancela la petición: si llega tarde
 * el servidor la trata como idempotente (`duplicate`) en el reintento.
 */
function withTimeout<T>(p: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error('sync_timeout')), ms);
    p.then(
      (v) => { clearTimeout(id); resolve(v); },
      (e: unknown) => { clearTimeout(id); reject(e instanceof Error ? e : new Error(String(e))); },
    );
  });
}

export function createSupabaseTransport(client: RpcClient, storeId: string, timeoutMs = 20_000): SyncTransport {
  return async (batch) => {
    const { data, error } = await withTimeout(
      client.rpc('sync_ledger_batch', { p_store_id: storeId, p_entries: batch }),
      timeoutMs,
    );
    if (error) throw new Error(error.message);
    const results = (data as { results?: unknown } | null)?.results;
    if (!Array.isArray(results)) throw new Error('invalid_sync_response');
    return results.map((r: { client_tx_id: string; status: SyncOutcome; reason?: string | null }): SyncResult => ({
      clientTxId: r.client_tx_id,
      status: r.status === 'rejected' && r.reason != null && CONFLICT_REASONS.has(r.reason) ? 'conflict' : r.status,
      reason: r.reason ?? null,
    }));
  };
}
