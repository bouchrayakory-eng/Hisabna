import { DUPLICATE_PAYMENT_REF, type ItemResult, type SyncTransport } from "./sync";

export type RpcError = { message: string; code?: string; details?: string | null; hint?: string | null; cause?: unknown };

/** Subconjunto estructural de supabase-js: evita añadir la dependencia a la app. */
export interface RpcClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: RpcError | null }>;
}

/** SQLSTATE de unique_violation en Postgres. */
const UNIQUE_VIOLATION = "23505";

/** Motivo genérico: otra restricción única distinta del recibo. También definitivo (no se reintenta). */
const UNIQUE_VIOLATION_OTHER = "unique_violation";
/** Nombres que identifican el índice único del recibo (reference_code == payment_ref de la app). */
const PAYMENT_REF_CONSTRAINT = /ledger_store_payment_ref_uq|payments_unique_ref_per_store|payment_ref|reference_code/i;

const isUniqueViolation = (e: RpcError): boolean => e.code === UNIQUE_VIOLATION || (typeof e.cause === "object" && e.cause !== null && (e.cause as { code?: unknown }).code === UNIQUE_VIOLATION);
const isPaymentRefConflict = (e: RpcError): boolean => PAYMENT_REF_CONSTRAINT.test(`${e.message} ${e.details ?? ""} ${e.hint ?? ""}`);

const OUTCOMES = new Set<ItemResult["status"]>(["inserted", "updated", "duplicate", "rejected"]);

/** Rechaza si no resuelve a tiempo. No cancela la petición: al reintentar el servidor responde `duplicate`. */
function withTimeout<T>(p: PromiseLike<T>, ms: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const id = setTimeout(() => reject(new Error("sync_timeout")), ms);
    p.then(
      (v) => {
        clearTimeout(id);
        resolve(v);
      },
      (e: unknown) => {
        clearTimeout(id);
        reject(e instanceof Error ? e : new Error(String(e)));
      },
    );
  });
}

type RawResult = { client_tx_id?: unknown; status?: unknown; reason?: unknown; server_id?: unknown };

export function createSupabaseTransport(client: RpcClient, storeId: string, timeoutMs = 20_000): SyncTransport {
  // Toda subida lleva p_store_id (los RPC lo usan como store_id de cada fila y comprueban que eres su dueño).
  // Un id vacío haría fallar TODO en el servidor: mejor fallar aquí, con un motivo claro.
  if (!storeId) throw new Error("missing_store_id");
  const call = async (fn: string, argName: string, batch: unknown[]): Promise<ItemResult[]> => {
    const { data, error } = await withTimeout(client.rpc(fn, { p_store_id: storeId, [argName]: batch }), timeoutMs);
    if (error && isUniqueViolation(error)) {
      // El RPC ya comprueba duplicados por elemento; esto solo ocurre en una carrera entre dos dispositivos.
      // Es DEFINITIVO (no transitorio): reintentar el mismo lote fallaría igual para siempre. Se aísla qué
      // elemento choca reenviando de uno en uno; el que sigue chocando se rechaza con un motivo entendible.
      if (batch.length > 1) {
        const out: ItemResult[] = [];
        for (const one of batch) out.push(...(await call(fn, argName, [one])));
        return out;
      }
      const id = (batch[0] as { client_tx_id?: unknown } | undefined)?.client_tx_id;
      const reason = isPaymentRefConflict(error) ? DUPLICATE_PAYMENT_REF : UNIQUE_VIOLATION_OTHER;
      return typeof id === "string" ? [{ clientTxId: id, status: "rejected", reason, serverId: null }] : [];
    }
    // 5xx / RLS / red: transitorio para el motor. El mensaje conserva el código y los detalles exactos del servidor
    // (p. ej. "store not found or access denied [42501]"): es lo que se muestra junto al registro pendiente.
    if (error) throw new Error(`${error.message}${error.code ? ` [${error.code}]` : ""}${error.details ? ` — ${error.details}` : ""}`);
    const results = (data as { results?: unknown } | null)?.results;
    if (!Array.isArray(results)) throw new Error("invalid_sync_response");
    return (results as RawResult[]).map((r) => {
      if (typeof r.client_tx_id !== "string" || !OUTCOMES.has(r.status as ItemResult["status"])) throw new Error("invalid_sync_response");
      return {
        clientTxId: r.client_tx_id,
        status: r.status as ItemResult["status"],
        reason: typeof r.reason === "string" ? r.reason : null,
        serverId: typeof r.server_id === "string" ? r.server_id : null,
      };
    });
  };
  return {
    stock: (b) => call("sync_stock_deltas_batch", "p_deltas", b),
    products: (b) => call("sync_products_batch", "p_products", b),
    customers: (b) => call("sync_customers_batch", "p_customers", b),
    orders: (b) => call("sync_orders_batch", "p_orders", b),
    ledger: (b) => call("sync_ledger_batch", "p_entries", b),
    paymentUpdates: (b) => call("sync_payment_updates_batch", "p_updates", b),
  };
}
