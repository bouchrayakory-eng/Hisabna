import type { SupabaseClient } from "@supabase/supabase-js";
import type { RemoteCustomer, RemoteData, RemoteLedger, RemoteOrder, RemoteProduct } from "../offline/pull";

/** PostgREST devuelve como máximo 1000 filas por petición: se pagina siempre. */
const PAGE = 1000;

const PRODUCT_COLS = "id, client_product_id, name, price_mru, stock_qty, track_stock, is_active, client_updated_at";
const CUSTOMER_COLS = "id, client_customer_id, name, phone, notes";
const ORDER_COLS =
  "id, client_order_id, customer_id, status, total_mru, paid_mru, settlement, payment_method, items_json, buyer_name, buyer_phone, source_id, closed_at, created_at";
const LEDGER_COLS =
  "id, customer_id, order_id, client_tx_id, entry_type, amount_mru, payment_method, reference_code, note, created_at, status, verified_at, verified_by";

/**
 * Descarga TODO lo de la tienda activa. Siempre filtra por `store_id` (además de la RLS por dueño) y pagina con
 * un orden estable. Lanza con el mensaje EXACTO de Supabase (tabla + error) para que la UI lo muestre; nunca
 * devuelve un resultado parcial como si fuera completo.
 */
export function createSupabasePuller(sb: SupabaseClient, storeId: string): () => Promise<RemoteData> {
  async function all<T>(table: string, columns: string): Promise<T[]> {
    const out: T[] = [];
    for (let from = 0; ; from += PAGE) {
      const { data, error } = await sb.from(table).select(columns).eq("store_id", storeId).order("id").range(from, from + PAGE - 1);
      if (error) throw new Error(`${table}: ${error.message}${error.code ? ` [${error.code}]` : ""}`);
      const rows = (data ?? []) as unknown as T[];
      out.push(...rows);
      if (rows.length < PAGE) return out;
    }
  }
  /**
   * Productos tolerantes: si la migración sync_products.sql aún no está ejecutada (faltan columnas), no se bloquea
   * la descarga de clientes/pedidos/asientos; se devuelve un aviso con el error exacto, que la UI muestra.
   */
  async function products(): Promise<{ rows: RemoteProduct[]; warning?: string }> {
    try {
      return { rows: await all<RemoteProduct>("products", PRODUCT_COLS) };
    } catch (e) {
      return { rows: [], warning: `${e instanceof Error ? e.message : String(e)} (¿ejecutaste supabase/sync_products.sql?)` };
    }
  }
  return async () => {
    const prod = await products();
    return {
      storeId,
      products: prod.rows,
      ...(prod.warning ? { warnings: [prod.warning] } : {}),
      customers: await all<RemoteCustomer>("customers", CUSTOMER_COLS),
      orders: await all<RemoteOrder>("orders", ORDER_COLS),
      ledger: await all<RemoteLedger>("ledger_entries", LEDGER_COLS),
    };
  };
}
