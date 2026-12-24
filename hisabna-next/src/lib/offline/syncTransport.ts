import type { ItemResult, SyncTransport } from "./sync";

/** Subconjunto estructural de supabase-js: evita añadir la dependencia a la app. */
export interface RpcClient {
  rpc(fn: string, args: Record<string, unknown>): PromiseLike<{ data: unknown; error: { message: string } | null }>;
}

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
  const call = async (fn: string, argName: string, batch: unknown[]): Promise<ItemResult[]> => {
    const { data, error } = await withTimeout(client.rpc(fn, { p_store_id: storeId, [argName]: batch }), timeoutMs);
    if (error) throw new Error(error.message); // 5xx / RLS / red: transitorio para el motor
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
    customers: (b) => call("sync_customers_batch", "p_customers", b),
    orders: (b) => call("sync_orders_batch", "p_orders", b),
    ledger: (b) => call("sync_ledger_batch", "p_entries", b),
  };
}
