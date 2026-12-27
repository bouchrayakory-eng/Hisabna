import type { OfflineDB } from "../offline/db";

export const ACTIVE_STORE_KEY = "hisabna.activeStore";
export const SYNC_OWNER_KEY = "syncStoreId";
export const KEEP_LOCAL_KEY = "hisabna.keepLocal";

export type StoreCache = Pick<Storage, "getItem" | "setItem" | "removeItem">;
/** Ids de las tiendas del usuario (RLS ya filtra por owner), la más antigua primero. */
export type ListStores = (userId: string) => Promise<string[]>;

type Cached = { userId: string; storeId: string };

function readCache(cache: StoreCache): Cached | null {
  try {
    const v = JSON.parse(cache.getItem(ACTIVE_STORE_KEY) ?? "null") as Partial<Cached> | null;
    return v && typeof v.userId === "string" && typeof v.storeId === "string" ? { userId: v.userId, storeId: v.storeId } : null;
  } catch {
    return null;
  }
}

export type StoreResolution =
  | { kind: "found"; storeId: string }
  /** El servidor respondió y el usuario no tiene ninguna fila en stores. */
  | { kind: "none" }
  /** Sin red o sin permisos: no se sabe; modo local sin avisos. */
  | { kind: "unavailable" };

/**
 * Tienda activa del usuario. La caché permite arrancar offline con la sesión ya guardada;
 * solo se consulta al servidor si no hay caché para ESTE usuario.
 */
export async function resolveActiveStoreDetailed(userId: string, cache: StoreCache, listStores: ListStores): Promise<StoreResolution> {
  const cached = readCache(cache);
  if (cached?.userId === userId) return { kind: "found", storeId: cached.storeId };
  try {
    const [first] = await listStores(userId);
    if (!first) return { kind: "none" };
    cache.setItem(ACTIVE_STORE_KEY, JSON.stringify({ userId, storeId: first } satisfies Cached));
    return { kind: "found", storeId: first };
  } catch {
    return { kind: "unavailable" };
  }
}

export type Revalidation = "same" | "changed" | "unknown";

/**
 * La caché de tienda activa permite arrancar offline, pero puede quedar obsoleta (tienda borrada, o una más antigua
 * que apareció después): cada dispositivo acabaría sincronizando contra una tienda distinta y "faltarían" datos.
 * Con red, se contrasta con el servidor usando la MISMA regla en todos los dispositivos (la tienda más antigua).
 * - "same": la caché es correcta. - "unknown": sin red/permisos o sin caché de este usuario: no se toca nada.
 * - "changed": la caché se corrigió (o se borró si ya no hay tiendas): hay que volver a resolver la tienda.
 */
export async function revalidateActiveStore(userId: string, cache: StoreCache, listStores: ListStores): Promise<Revalidation> {
  const cached = readCache(cache);
  if (cached?.userId !== userId) return "unknown";
  let ids: string[];
  try {
    ids = await listStores(userId);
  } catch {
    return "unknown";
  }
  const [first] = ids;
  if (first === cached.storeId) return "same";
  if (first) cache.setItem(ACTIVE_STORE_KEY, JSON.stringify({ userId, storeId: first } satisfies Cached));
  else cache.removeItem(ACTIVE_STORE_KEY); // el servidor respondió y ya no hay ninguna tienda
  return "changed";
}

export async function resolveActiveStore(userId: string, cache: StoreCache, listStores: ListStores): Promise<string | null> {
  const r = await resolveActiveStoreDetailed(userId, cache, listStores);
  return r.kind === "found" ? r.storeId : null;
}

/** Tienda activa en caché para ESTE usuario (lectura síncrona, sin red). */
export function getCachedStoreId(cache: StoreCache, userId: string): string | null {
  const cached = readCache(cache);
  return cached?.userId === userId ? cached.storeId : null;
}

/** ¿Hay tienda activa en caché? Lectura síncrona para anticipar el botón "Sincronizar" sin parpadeo. */
export function hasCachedStore(cache: StoreCache): boolean {
  return readCache(cache) !== null;
}

export function clearActiveStore(cache: StoreCache): void {
  cache.removeItem(ACTIVE_STORE_KEY);
  cache.removeItem(KEEP_LOCAL_KEY);
}

/** Decisión explícita "mantener en local sin sincronizar" para un usuario+tienda concretos. */
export function isKeepLocal(cache: StoreCache, userId: string, storeId: string): boolean {
  return cache.getItem(KEEP_LOCAL_KEY) === `${userId}:${storeId}`;
}

export function setKeepLocal(cache: StoreCache, userId: string, storeId: string): void {
  cache.setItem(KEEP_LOCAL_KEY, `${userId}:${storeId}`);
}

/**
 * Los datos locales pertenecen a UNA tienda. La primera vez se fija; si luego inicia sesión
 * otra tienda se devuelve false (no se sincroniza) para no volcar datos de A en la cuenta de B.
 */
export async function claimSyncOwner(db: OfflineDB, storeId: string): Promise<boolean> {
  return db.transaction("rw", db.settings, async () => {
    const row = await db.settings.get(SYNC_OWNER_KEY);
    if (!row) {
      await db.settings.put({ key: SYNC_OWNER_KEY, value: storeId });
      return true;
    }
    return row.value === storeId;
  });
}

/**
 * Descarta TODOS los datos locales (clientes, saldos, pedidos, catálogo, cola) y fija `storeId`
 * como dueña. Una sola transacción: o se borra todo o nada.
 */
export async function discardLocalData(db: OfflineDB, storeId: string): Promise<void> {
  await db.transaction("rw", [db.customers, db.ledger_entries, db.sync_queue, db.products, db.orders, db.settings], async () => {
    await Promise.all([db.customers.clear(), db.ledger_entries.clear(), db.sync_queue.clear(), db.products.clear(), db.orders.clear()]);
    // settings se vacía entero (no solo el dueño): evita arrastrar ajustes de la otra tienda.
    await db.settings.clear();
    await db.settings.put({ key: SYNC_OWNER_KEY, value: storeId });
  });
}
