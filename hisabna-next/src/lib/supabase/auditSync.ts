import { flushAudit, mergeRemoteAudit, type AuditRow } from "../offline/audit";
import { getDb } from "../offline/db";
import { getCachedStoreId, SYNC_OWNER_KEY } from "./activeStore";
import { getSupabase } from "./client";

/** Contexto común: sesión + tienda activa en caché que además es dueña de los datos locales. Null = solo local. */
async function activeContext() {
  const sb = getSupabase();
  if (!sb || typeof navigator === "undefined" || !navigator.onLine) return null;
  const { data } = await sb.auth.getSession();
  const userId = data.session?.user.id;
  if (!userId) return null;
  const storeId = getCachedStoreId(localStorage, userId);
  const db = getDb();
  if (!storeId || (await db.settings.get(SYNC_OWNER_KEY))?.value !== storeId) return null;
  return { sb, storeId, db };
}

/**
 * Descarga los últimos registros de auditoría de la tienda activa (RLS: solo si eres su dueño) y los
 * fusiona en local. Mejor esfuerzo y nunca lanza: sin tienda, sin red o sin la tabla devuelve 0.
 */
export async function pullAuditRemote(limit = 200): Promise<number> {
  try {
    const ctx = await activeContext();
    if (!ctx) return 0;
    const { data, error } = await ctx.sb
      .from("audit_log")
      .select("id, store_id, actor_user_id, entity_type, entity_id, action, summary_json, created_at")
      .eq("store_id", ctx.storeId)
      .order("created_at", { ascending: false })
      .limit(limit);
    if (error || !data) return 0;
    return await mergeRemoteAudit(ctx.db, ctx.storeId, data as AuditRow[]);
  } catch {
    return 0;
  }
}

let inFlight: Promise<number> | null = null;

/**
 * Sube a Supabase los registros de auditoría pendientes. Mejor esfuerzo: sin sesión, sin tienda, sin red
 * o sin la tabla (supabase/audit_log.sql sin ejecutar) devuelve 0 y los registros siguen en local.
 * NUNCA lanza, para poder llamarlo sin await desde cualquier flujo.
 */
export function flushAuditRemote(): Promise<number> {
  inFlight ??= run().finally(() => {
    inFlight = null;
  });
  return inFlight;
}

async function run(): Promise<number> {
  try {
    const ctx = await activeContext();
    if (!ctx) return 0;
    const { sb, storeId, db } = ctx;
    return await flushAudit(db, storeId, async (rows) => {
      // upsert + ignoreDuplicates = INSERT … ON CONFLICT DO NOTHING: reenviar es idempotente y no hace falta política UPDATE.
      const { error } = await sb.from("audit_log").upsert(rows, { onConflict: "id", ignoreDuplicates: true });
      if (error) throw new Error(error.message);
    });
  } catch {
    return 0;
  }
}
