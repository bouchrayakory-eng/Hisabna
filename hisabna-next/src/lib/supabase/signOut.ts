import { countPendingAudit } from "../offline/audit";
import type { OfflineDB } from "../offline/db";
import { clearActiveStore, type StoreCache } from "./activeStore";

/** Cambios que NO están en el servidor: cola (pendientes, en curso o en conflicto) + auditoría sin subir. */
export async function countUnsent(db: OfflineDB): Promise<number> {
  const [queue, audit] = await Promise.all([db.sync_queue.where("status").anyOf("pending", "syncing", "conflict").count(), countPendingAudit(db)]);
  return queue + audit;
}

/**
 * Borra TODO lo de la tienda/cuenta anterior de este dispositivo: IndexedDB completa (clientes, productos,
 * pedidos, asientos, cola, ajustes de tienda, auditoría local) y la tienda activa en caché. No toca las
 * preferencias de apariencia/idioma (no son datos de la cuenta). Una sola transacción: o todo o nada.
 */
export async function wipeLocalData(db: OfflineDB, cache: StoreCache): Promise<void> {
  await db.transaction("rw", [db.customers, db.ledger_entries, db.sync_queue, db.products, db.orders, db.settings, db.audit_log], async () => {
    await Promise.all([
      db.customers.clear(),
      db.ledger_entries.clear(),
      db.sync_queue.clear(),
      db.products.clear(),
      db.orders.clear(),
      db.settings.clear(), // incluye el dueño de los datos (syncStoreId) y el nombre/teléfono de la tienda
      db.audit_log.clear(),
    ]);
  });
  clearActiveStore(cache);
}

/**
 * Cierra la sesión y, SOLO si el cierre tuvo éxito, borra los datos locales. Si `signOut` falla lanza y no
 * se borra nada (el usuario sigue dentro con sus datos). El llamador decide antes si hay cambios sin subir.
 */
export async function signOutAndWipe(
  sb: { auth: { signOut: () => Promise<{ error: unknown }> } },
  db: OfflineDB,
  cache: StoreCache,
): Promise<void> {
  const { error } = await sb.auth.signOut();
  if (error) throw error instanceof Error ? error : new Error(String(error));
  await wipeLocalData(db, cache);
}
