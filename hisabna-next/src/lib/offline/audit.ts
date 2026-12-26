import { SYNC_OWNER_KEY } from "../supabase/activeStore";
import {
  getDb,
  type AuditAction,
  type AuditEntityType,
  type AuditSummary,
  type LocalAuditEntry,
  type OfflineDB,
} from "./db";

export type AuditInput = {
  entityType: AuditEntityType;
  entityId: string;
  action: AuditAction;
  summary: AuditSummary;
  actorUserId?: string | undefined;
};

/** Escribe el registro en local (siempre, también offline). Es la cola de respaldo de la subida. */
export async function recordAudit(
  input: AuditInput,
  db: OfflineDB = getDb(),
  now: () => number = Date.now,
): Promise<LocalAuditEntry> {
  const storeId = (await db.settings.get(SYNC_OWNER_KEY))?.value;
  const entry: LocalAuditEntry = {
    id: crypto.randomUUID(),
    entityType: input.entityType,
    entityId: input.entityId,
    action: input.action,
    summary: input.summary,
    createdAt: now(),
    syncStatus: "pending",
    ...(storeId ? { storeId } : {}),
    ...(input.actorUserId ? { actorUserId: input.actorUserId } : {}),
  };
  await db.audit_log.add(entry);
  return entry;
}

/**
 * Igual que recordAudit pero NUNCA lanza: la auditoría no puede romper el borrado/archivado que ya se hizo.
 * Devuelve null si no se pudo guardar.
 */
export async function recordAuditSafe(
  input: AuditInput,
  db: OfflineDB = getDb(),
  now: () => number = Date.now,
): Promise<LocalAuditEntry | null> {
  try {
    return await recordAudit(input, db, now);
  } catch {
    return null;
  }
}

/** Forma de la fila en Supabase (supabase/audit_log.sql). */
export type AuditRow = {
  id: string;
  store_id: string;
  actor_user_id: string | null;
  entity_type: AuditEntityType;
  entity_id: string;
  action: AuditAction;
  summary_json: AuditSummary;
  created_at: string;
};

export const toAuditRow = (e: LocalAuditEntry, storeId: string): AuditRow => ({
  id: e.id,
  store_id: storeId,
  actor_user_id: e.actorUserId ?? null,
  entity_type: e.entityType,
  entity_id: e.entityId,
  action: e.action,
  summary_json: e.summary,
  created_at: new Date(e.createdAt).toISOString(),
});

/**
 * Sube los registros pendientes de la tienda `storeId` (y los que aún no tenían tienda asignada).
 * `send` debe ser idempotente por `id` (upsert que ignora duplicados). Si lanza, nada se marca como subido
 * y se reintentará en el siguiente intento. Devuelve cuántos se subieron.
 */
export async function flushAudit(
  db: OfflineDB,
  storeId: string,
  send: (rows: AuditRow[]) => Promise<void>,
  batchSize = 100,
): Promise<number> {
  const pending = (await db.audit_log.where("syncStatus").equals("pending").toArray())
    .filter((e) => e.storeId === undefined || e.storeId === storeId)
    .sort((a, b) => a.createdAt - b.createdAt)
    .slice(0, batchSize);
  if (pending.length === 0) return 0;
  await send(pending.map((e) => toAuditRow(e, storeId)));
  await db.audit_log.bulkPut(pending.map((e) => ({ ...e, storeId, syncStatus: "synced" as const })));
  return pending.length;
}

/** Historial local (más reciente primero), filtrable por tipo. Solo registros de la tienda dueña de los datos locales. */
export async function listAudit(
  db: OfflineDB = getDb(),
  filter: AuditEntityType | "all" = "all",
): Promise<LocalAuditEntry[]> {
  const owner = (await db.settings.get(SYNC_OWNER_KEY))?.value;
  const rows = await db.audit_log.orderBy("createdAt").reverse().toArray();
  return rows.filter((e) => (filter === "all" || e.entityType === filter) && (owner === undefined || e.storeId === undefined || e.storeId === owner));
}

/**
 * Incorpora al almacén local los registros que ya están en Supabase (otros dispositivos o reinstalaciones),
 * como `synced`. Nunca pisa un registro local con el mismo id (conserva su estado de subida).
 * Devuelve cuántos eran nuevos.
 */
export async function mergeRemoteAudit(db: OfflineDB, storeId: string, rows: readonly AuditRow[]): Promise<number> {
  if (rows.length === 0) return 0;
  const existing = new Set((await db.audit_log.bulkGet(rows.map((r) => r.id))).flatMap((e) => (e ? [e.id] : [])));
  const fresh: LocalAuditEntry[] = rows
    .filter((r) => !existing.has(r.id))
    .map((r) => ({
      id: r.id,
      storeId,
      entityType: r.entity_type,
      entityId: r.entity_id,
      action: r.action,
      summary: r.summary_json ?? {},
      createdAt: Date.parse(r.created_at) || 0,
      syncStatus: "synced" as const,
      ...(r.actor_user_id ? { actorUserId: r.actor_user_id } : {}),
    }));
  if (fresh.length > 0) await db.audit_log.bulkAdd(fresh);
  return fresh.length;
}

/** Registros locales aún sin subir a Supabase (para el contador discreto). */
export const countPendingAudit = (db: OfflineDB = getDb()): Promise<number> => db.audit_log.where("syncStatus").equals("pending").count();
