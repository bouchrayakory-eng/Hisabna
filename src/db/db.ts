/** Envoltorio mínimo sobre IndexedDB (sin dependencias). */
export type StoreName = 'customers' | 'products' | 'entries' | 'orders';
const STORES: readonly StoreName[] = ['customers', 'products', 'entries', 'orders'];
const DB_NAME = 'hisabna';
const DB_VERSION = 1;

let dbPromise: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  dbPromise ??= new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      for (const s of STORES) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: 'id' });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  return dbPromise;
}

export async function getAll<T>(store: StoreName): Promise<T[]> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const req = db.transaction(store, 'readonly').objectStore(store).getAll();
    req.onsuccess = () => resolve(req.result as T[]);
    req.onerror = () => reject(req.error);
  });
}

export interface Write {
  store: StoreName;
  value: { id: string };
}

/** Escritura atómica: todas o ninguna (p.ej. pedido + asientos del ledger). */
export async function putAll(writes: readonly Write[]): Promise<void> {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction([...new Set(writes.map((w) => w.store))], 'readwrite');
    for (const w of writes) tx.objectStore(w.store).put(w.value);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}
