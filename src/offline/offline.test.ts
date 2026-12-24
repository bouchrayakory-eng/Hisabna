import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { OfflineDB, type LocalCustomer } from './db';
import { RecordLedgerError, recordLedgerEntry } from './ledgerService';
import { backoffDelay, createSyncEngine, type SyncResult, type SyncTransport } from './syncEngine';

let db: OfflineDB;
let clock: number;
const now = (): number => clock;

const customer = (id: string): LocalCustomer => ({
  id, name: 'Ali', phone: '22244000000', lang: 'fr', createdAt: 0, balance: 0, updatedAt: 0,
});

beforeEach(async () => {
  db = new OfflineDB(`test-${crypto.randomUUID()}`);
  clock = 1_000_000;
  await db.customers.add(customer('c1'));
});

const record = (kind: 'debt' | 'payment', amount: number) =>
  recordLedgerEntry({ customerId: 'c1', kind, amount, ...(kind === 'payment' ? { method: 'cash' as const } : {}) }, db, now);

describe('recordLedgerEntry', () => {
  it('guarda el asiento, recalcula el saldo y encola la mutación', async () => {
    await record('debt', 500);
    const r = await record('payment', 200);
    expect(r.balance).toBe(300);
    expect((await db.customers.get('c1'))?.balance).toBe(300);
    const q = await db.sync_queue.toArray();
    expect(q).toHaveLength(2);
    expect(q[1]?.payload).toMatchObject({ entry_type: 'payment', amount_mru: 200, payment_method: 'cash' });
    expect(q[0]?.clientTxId).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('valida importe, método y cliente sin escribir nada', async () => {
    await expect(record('debt', 0)).rejects.toMatchObject({ code: 'invalid_amount' });
    await expect(record('debt', 1.5)).rejects.toBeInstanceOf(RecordLedgerError);
    await expect(recordLedgerEntry({ customerId: 'c1', kind: 'payment', amount: 5 }, db, now))
      .rejects.toMatchObject({ code: 'method_required' });
    await expect(recordLedgerEntry({ customerId: 'nope', kind: 'debt', amount: 5 }, db, now))
      .rejects.toMatchObject({ code: 'customer_not_found' });
    expect(await db.ledger_entries.count()).toBe(0);
    expect(await db.sync_queue.count()).toBe(0);
  });
});

describe('syncEngine', () => {
  const engineWith = (transport: SyncTransport) =>
    createSyncEngine({ transport, database: db, now, random: () => 0.5, baseDelayMs: 1000, maxDelayMs: 8000 });

  it('vacía la cola y marca synced (inserted y duplicate)', async () => {
    await record('debt', 100);
    await record('debt', 50);
    const sent: string[] = [];
    const e = engineWith(async (batch) => {
      sent.push(...batch.map((b) => b.client_tx_id));
      return batch.map((b, i): SyncResult => ({ clientTxId: b.client_tx_id, status: i === 0 ? 'inserted' : 'duplicate' }));
    });
    await e.syncNow();
    expect(await db.sync_queue.count()).toBe(0);
    expect((await db.ledger_entries.toArray()).every((x) => x.syncStatus === 'synced')).toBe(true);
    expect(sent).toHaveLength(2);
  });

  it('no envía dos veces en paralelo (anti doble envío)', async () => {
    await record('debt', 100);
    let calls = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => { release = r; });
    const e = engineWith(async (batch) => {
      calls++;
      await gate;
      return batch.map((b): SyncResult => ({ clientTxId: b.client_tx_id, status: 'inserted' }));
    });
    const p1 = e.syncNow();
    const p2 = e.syncNow();
    release();
    await Promise.all([p1, p2]);
    expect(calls).toBe(1);
    expect(await db.sync_queue.count()).toBe(0);
  });

  it('aplica backoff exponencial ante fallos y reintenta al vencer', async () => {
    await record('debt', 100);
    let fail = true;
    const e = engineWith(async (batch) => {
      if (fail) throw new Error('network');
      return batch.map((b): SyncResult => ({ clientTxId: b.client_tx_id, status: 'inserted' }));
    });
    await e.syncNow();
    let item = (await db.sync_queue.toArray())[0]!;
    expect(item).toMatchObject({ status: 'pending', attempts: 1, lastError: 'network' });
    expect(item.nextAttemptAt).toBe(clock + 750 + 0); // jitter 0.5 sobre 1000 => 500 + 250

    await e.syncNow(); // aún no vence: no se reintenta
    expect((await db.sync_queue.toArray())[0]!.attempts).toBe(1);

    clock += 1000;
    await e.syncNow();
    item = (await db.sync_queue.toArray())[0]!;
    expect(item.attempts).toBe(2);
    expect(item.nextAttemptAt).toBe(clock + 1500); // 2000 con jitter 0.5

    fail = false;
    clock += 2000;
    await e.syncNow();
    expect(await db.sync_queue.count()).toBe(0);
  });

  it('marca needs_review ante conflicto y no lo reintenta', async () => {
    await record('payment', 100);
    let calls = 0;
    const e = engineWith(async (batch) => {
      calls++;
      return batch.map((b): SyncResult => ({ clientTxId: b.client_tx_id, status: 'conflict', reason: 'balance_conflict' }));
    });
    await e.syncNow();
    await e.syncNow();
    expect(calls).toBe(1);
    expect((await db.sync_queue.toArray())[0]).toMatchObject({ status: 'needs_review', lastError: 'balance_conflict' });
    expect((await db.ledger_entries.toArray())[0]).toMatchObject({ syncStatus: 'needs_review', reviewReason: 'balance_conflict' });
  });

  it('recupera ítems "sending" huérfanos tras el lease', async () => {
    await record('debt', 100);
    await db.sync_queue.toCollection().modify({ status: 'sending', sendingAt: clock });
    let calls = 0;
    const e = createSyncEngine({
      database: db, now, leaseMs: 5000,
      transport: async (b) => { calls++; return b.map((x): SyncResult => ({ clientTxId: x.client_tx_id, status: 'inserted' })); },
    });
    await e.syncNow();
    expect(calls).toBe(0);
    clock += 5000;
    await e.syncNow();
    expect(calls).toBe(1);
  });
});

describe('backoffDelay', () => {
  it('crece ×2 y se topa en max', () => {
    const r = () => 1; // jitter máximo => exp completo
    expect([1, 2, 3, 4, 5].map((n) => backoffDelay(n, 1000, 8000, r))).toEqual([1000, 2000, 4000, 8000, 8000]);
  });
});
