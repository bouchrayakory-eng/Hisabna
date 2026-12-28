import { SYNC_OWNER_KEY } from "../supabase/activeStore";
import { normalizePaymentRef } from "../paymentRef";
import {
  entryStatus,
  PAY_METHODS,
  type EntryKind,
  type LocalCustomer,
  type LocalLedgerEntry,
  type LocalOrder,
  type LocalProduct,
  type OfflineDB,
  type OrderLine,
  type PayMethod,
  type PaymentStatus,
  type Settlement,
} from "./db";
import { recomputeBalance } from "./ledger";

/** Claves de `settings` con el resultado de la última descarga (la barra de estado muestra el error). */
export const PULL_ERROR_KEY = "syncPullError";
export const PULL_AT_KEY = "syncPullAt";

/** Filas tal como las devuelve Supabase (supabase/schema.sql + sync_customers_orders.sql + payment_antifraud.sql). */
export type RemoteCustomer = {
  id: string;
  client_customer_id: string | null;
  name: string;
  phone: string | null;
  notes: string | null;
};
export type RemoteOrder = {
  id: string;
  client_order_id: string | null;
  customer_id: string | null;
  status: "pending" | "completed" | "cancelled";
  total_mru: number | string;
  paid_mru: number | string | null;
  settlement: Settlement | null;
  payment_method: PayMethod | null;
  items_json: unknown;
  buyer_name: string | null;
  buyer_phone: string | null;
  source_id: string | null;
  closed_at: string | null;
  created_at: string;
};
export type RemoteLedger = {
  id: string;
  customer_id: string;
  order_id: string | null;
  client_tx_id: string;
  entry_type: EntryKind;
  amount_mru: number | string;
  payment_method: PayMethod | null;
  reference_code: string | null;
  note: string | null;
  created_at: string;
  status: PaymentStatus | null;
  verified_at: string | null;
  verified_by: string | null;
};
export type RemoteProduct = {
  id: string;
  client_product_id: string | null;
  name: string;
  price_mru: number | string;
  stock_qty: number | string | null;
  /** false = sin control de stock (local: stock null). */
  track_stock: boolean | null;
  is_active: boolean | null;
  client_updated_at: string | null;
};
/** Todo lo de UNA tienda. `storeId` viaja con los datos para que la fusión compruebe que es la dueña de lo local. */
export type RemoteData = {
  storeId: string;
  /** Avisos de descarga parcial (p. ej. productos sin migrar): se muestran, no se ocultan. */
  warnings?: string[];
  products: RemoteProduct[];
  customers: RemoteCustomer[]; orders: RemoteOrder[]; ledger: RemoteLedger[];
};

export type MergeReport = {
  /** La tienda no es la dueña de los datos locales: no se tocó nada. */
  skipped: boolean;
  products: number;
  customers: number;
  orders: number;
  ledger: number;
  /** Filas que no se pudieron enlazar (p. ej. asiento cuyo cliente no está) y se ignoraron. */
  unlinked: number;
};

const num = (v: number | string | null | undefined): number => {
  const n = Number(v ?? 0);
  return Number.isFinite(n) ? n : 0;
};
const ms = (iso: string | null | undefined, fallback: number): number => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isNaN(t) ? fallback : t;
};

function parseLines(raw: unknown): OrderLine[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((l): OrderLine[] => {
    const o = l as Partial<OrderLine> | null;
    return o && typeof o.productId === "string" && typeof o.name === "string" && Number.isSafeInteger(o.price) && Number.isSafeInteger(o.qty)
      ? [{ productId: o.productId, name: o.name, price: o.price as number, qty: o.qty as number }]
      : [];
  });
}

/**
 * Fusiona en IndexedDB lo que hay en el servidor para `data.storeId`, en UNA transacción.
 *
 * Reglas de seguridad:
 *  - Solo si `data.storeId` es la dueña de los datos locales (SYNC_OWNER_KEY): nunca mezcla tiendas.
 *  - Nunca pisa trabajo local sin subir: un cliente/pedido/asiento con operaciones pendientes en la cola no se modifica.
 *  - Idempotente: reejecutarla no duplica (enlaza por serverId, client_customer_id/client_order_id y client_tx_id).
 *  - HSB1: un pedido remoto cuyo `source_id` ya existe en local no se vuelve a insertar (mismo mensaje = un pedido).
 *  - Catálogo: gana la edición más reciente (client_updated_at); un producto con cambios en cola no se toca.
 *  - No toca la cola ni la auditoría.
 */
export async function mergeRemote(db: OfflineDB, data: RemoteData, now: () => number = Date.now): Promise<MergeReport> {
  const report: MergeReport = { skipped: false, products: 0, customers: 0, orders: 0, ledger: 0, unlinked: 0 };
  await db.transaction("rw", [db.products, db.customers, db.orders, db.ledger_entries, db.sync_queue, db.settings], async () => {
    if ((await db.settings.get(SYNC_OWNER_KEY))?.value !== data.storeId) {
      report.skipped = true;
      return;
    }
    const ts = now();
    const queued = await db.sync_queue.where("status").anyOf("pending", "syncing", "conflict").toArray();
    const queuedKeys = new Set(queued.map((q) => `${q.entity}:${q.entityId}`));

    // ---- productos ----
    // Nombre/precio/activo: gana la edición más reciente (client_updated_at) y un producto con instantánea en cola no
    // se toca. STOCK: la verdad es la del servidor (suma de los deltas de todos los dispositivos) MÁS los deltas
    // propios aún sin subir; así una venta local no se pierde ni se cuenta dos veces.
    const pendingStock = new Map<string, number>();
    for (const q of queued) {
      if (q.entity === "stock" && (q.status === "pending" || q.status === "syncing")) {
        pendingStock.set(q.entityId, (pendingStock.get(q.entityId) ?? 0) + q.payload.delta);
      }
    }
    const localProducts = await db.products.toArray();
    const prodByLocalId = new Map(localProducts.map((p) => [p.id, p]));
    const prodByServerId = new Map(localProducts.flatMap((p) => (p.serverId ? [[p.serverId, p] as const] : [])));
    for (const r of data.products ?? []) {
      let local = prodByServerId.get(r.id);
      const viaClient = r.client_product_id ? prodByLocalId.get(r.client_product_id) : undefined;
      if (!local && viaClient && (!viaClient.serverId || viaClient.serverId === r.id)) local = viaClient;
      const remoteAt = ms(r.client_updated_at, 0);
      const name = (r.name ?? "").trim().replace(/\s+/g, " ");
      const price = Math.round(num(r.price_mru));
      if (name === "" || price <= 0) continue; // fila no válida para este catálogo
      const remoteTracked = !(r.track_stock === false || r.stock_qty === null);
      const remoteStock = Math.max(0, Math.round(num(r.stock_qty)));
      const active = r.is_active !== false;
      if (local) {
        if (queuedKeys.has(`product:${local.id}`)) continue; // cambio propio pendiente: manda lo local
        const newer = remoteAt > local.updatedAt;
        const tracked = newer ? remoteTracked : local.stock !== null;
        const stock = !tracked ? null : remoteTracked ? Math.max(0, remoteStock + (pendingStock.get(local.id) ?? 0)) : local.stock;
        const next = { name: newer ? name : local.name, price: newer ? price : local.price, active: newer ? active : local.active, stock };
        const changed = next.name !== local.name || next.price !== local.price || next.active !== local.active || next.stock !== local.stock;
        const link = local.serverId !== r.id;
        if (!changed && !link) continue;
        await db.products.update(local.id, { ...next, serverId: r.id, ...(newer && remoteAt > 0 ? { updatedAt: remoteAt } : {}) });
        if (changed) report.products++;
        continue;
      }
      const taken = r.client_product_id ? await db.products.get(r.client_product_id) : undefined;
      const newId = r.client_product_id && !taken ? r.client_product_id : crypto.randomUUID();
      const p: LocalProduct = {
        id: newId,
        name,
        price,
        stock: remoteTracked ? remoteStock : null,
        active,
        updatedAt: remoteAt > 0 ? remoteAt : ts,
        serverId: r.id,
      };
      await db.products.add(p);
      report.products++;
    }

    // ---- clientes ----
    const localCustomers = await db.customers.toArray();
    const byLocalId = new Map(localCustomers.map((c) => [c.id, c]));
    const byServerId = new Map(localCustomers.flatMap((c) => (c.serverId ? [[c.serverId, c] as const] : [])));
    const localIdOf = new Map<string, string>(); // id del servidor -> id local
    for (const [sid, c] of byServerId) localIdOf.set(sid, c.id);

    for (const r of data.customers) {
      let local = byServerId.get(r.id);
      const viaClientId = r.client_customer_id ? byLocalId.get(r.client_customer_id) : undefined;
      if (!local && viaClientId && (!viaClientId.serverId || viaClientId.serverId === r.id)) local = viaClientId;
      if (local) {
        if (!local.serverId) {
          await db.customers.update(local.id, { serverId: r.id });
          report.customers++;
        }
        localIdOf.set(r.id, local.id);
        continue;
      }
      // Creado en otro dispositivo: se incorpora con el id de origen (o uno nuevo si el servidor no lo conoce).
      const id = r.client_customer_id && !byLocalId.has(r.client_customer_id) ? r.client_customer_id : crypto.randomUUID();
      const c: LocalCustomer = {
        id,
        name: r.name,
        phone: (r.phone ?? "").replace(/\D/g, ""),
        ...(r.notes ? { notes: r.notes } : {}),
        balance: 0,
        updatedAt: ts,
        serverId: r.id,
      };
      await db.customers.add(c);
      byLocalId.set(id, c);
      localIdOf.set(r.id, id);
      report.customers++;
    }

    // ---- pedidos ----
    const localOrders = await db.orders.toArray();
    const ordersByLocalId = new Map(localOrders.map((o) => [o.id, o]));
    const ordersByServerId = new Map(localOrders.flatMap((o) => (o.serverId ? [[o.serverId, o] as const] : [])));
    const sourceIds = new Set(localOrders.flatMap((o) => (o.sourceId ? [o.sourceId] : [])));
    const orderLocalIdOf = new Map<string, string>();
    for (const [sid, o] of ordersByServerId) orderLocalIdOf.set(sid, o.id);

    for (const r of data.orders) {
      if (r.status === "cancelled") continue;
      let local = ordersByServerId.get(r.id);
      const viaClientId = r.client_order_id ? ordersByLocalId.get(r.client_order_id) : undefined;
      if (!local && viaClientId && (!viaClientId.serverId || viaClientId.serverId === r.id)) local = viaClientId;
      if (local) {
        orderLocalIdOf.set(r.id, local.id);
        if (queuedKeys.has(`order:${local.id}`)) continue; // cambios locales sin subir: manda lo local
        const patch: Partial<LocalOrder> = {};
        if (!local.serverId) patch.serverId = r.id;
        if (local.closedAt === undefined && r.status === "completed") {
          patch.paid = num(r.paid_mru);
          if (r.settlement) patch.settlement = r.settlement;
          if (r.payment_method && num(r.paid_mru) > 0) patch.method = r.payment_method;
          patch.closedAt = ms(r.closed_at, ts);
        }
        if (Object.keys(patch).length > 0) {
          await db.orders.update(local.id, patch);
          report.orders++;
        }
        continue;
      }
      if (r.source_id && sourceIds.has(r.source_id)) continue; // HSB1: ya registrado en este dispositivo
      const customerId = r.customer_id ? (localIdOf.get(r.customer_id) ?? null) : null;
      const id = r.client_order_id && !ordersByLocalId.has(r.client_order_id) ? r.client_order_id : crypto.randomUUID();
      const o: LocalOrder = {
        id,
        customerId,
        buyerName: r.buyer_name ?? (customerId ? (byLocalId.get(customerId)?.name ?? "") : ""),
        buyerPhone: r.buyer_phone ?? "",
        lines: parseLines(r.items_json),
        total: num(r.total_mru),
        paid: num(r.paid_mru),
        createdAt: ms(r.created_at, ts),
        serverId: r.id,
        ...(r.settlement ? { settlement: r.settlement } : {}),
        ...(r.payment_method && num(r.paid_mru) > 0 ? { method: r.payment_method } : {}),
        ...(r.status === "completed" ? { closedAt: ms(r.closed_at, ts) } : {}),
        ...(r.source_id ? { sourceId: r.source_id } : {}),
      };
      await db.orders.add(o);
      ordersByLocalId.set(id, o);
      orderLocalIdOf.set(r.id, id);
      if (r.source_id) sourceIds.add(r.source_id);
      report.orders++;
    }

    // ---- asientos del ledger ----
    const touched = new Set<string>();
    for (const r of data.ledger) {
      const customerId = localIdOf.get(r.customer_id);
      if (!customerId) {
        report.unlinked++;
        continue;
      }
      const status: PaymentStatus = r.status ?? "verified";
      const existing = await db.ledger_entries.where("clientTxId").equals(r.client_tx_id).first();
      if (existing) {
        // Solo asientos ya sincronizados y sin cambios propios en cola (verificación/corrección de referencia).
        if (existing.syncStatus !== "synced" || queuedKeys.has(`ledger_status:${existing.id}`)) continue;
        const ref = normalizePaymentRef(r.reference_code);
        const verifiedAt = r.verified_at ? ms(r.verified_at, ts) : null;
        const changed =
          existing.kind === "payment" &&
          (entryStatus(existing) !== status || (existing.referenceCode ?? "") !== ref || (existing.verifiedAt ?? null) !== verifiedAt);
        if (!changed) continue;
        await db.ledger_entries.update(existing.id, {
          status,
          referenceCode: ref || undefined,
          verifiedAt: verifiedAt ?? undefined,
          ...(r.verified_by ? { verifiedBy: r.verified_by } : {}),
        });
        touched.add(existing.customerId);
        report.ledger++;
        continue;
      }
      const method = r.payment_method && PAY_METHODS.includes(r.payment_method) ? r.payment_method : undefined;
      const ref = normalizePaymentRef(r.reference_code);
      const orderId = r.order_id ? orderLocalIdOf.get(r.order_id) : undefined;
      const id = (await db.ledger_entries.get(r.client_tx_id)) ? crypto.randomUUID() : r.client_tx_id;
      const entry: LocalLedgerEntry = {
        id,
        clientTxId: r.client_tx_id,
        customerId,
        kind: r.entry_type,
        amount: Math.round(num(r.amount_mru)),
        note: r.note ?? "",
        createdAt: ms(r.created_at, ts),
        syncStatus: "synced",
        ...(r.entry_type === "payment" ? { status } : {}),
        ...(r.verified_at ? { verifiedAt: ms(r.verified_at, ts) } : {}),
        ...(r.verified_by ? { verifiedBy: r.verified_by } : {}),
        ...(orderId ? { orderId } : {}),
        ...(method ? { method } : {}),
        ...(ref ? { referenceCode: ref } : {}),
      };
      await db.ledger_entries.add(entry);
      touched.add(customerId);
      report.ledger++;
    }
    for (const id of touched) await recomputeBalance(db, id, ts);
  });
  return report;
}
