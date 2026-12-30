import { toCsv, toCsvCell, dateTimeStamp } from "./csv";
import { entryStatus, type LocalCustomer, type LocalLedgerEntry, type LocalProduct, type OfflineDB } from "./offline/db";

/** Cabeceras ya traducidas (vienen del diccionario del idioma activo). */
export type ExportHeaders = {
  customers: { name: string; phone: string; balance: string; updated: string };
  payments: { date: string; customer: string; phone: string; amount: string; ref: string; status: string; reason: string };
  products: { name: string; price: string; stock: string; status: string; updated: string };
};

export type ExportData = { customers: LocalCustomer[]; ledger: LocalLedgerEntry[]; products: LocalProduct[] };

/** Lee SOLO lo que hay en IndexedDB (que por construcción es de la tienda activa: ver claimSyncOwner / cierre de sesión). */
export async function loadExportData(db: OfflineDB): Promise<ExportData> {
  const [customers, ledger, products] = await Promise.all([db.customers.toArray(), db.ledger_entries.toArray(), db.products.toArray()]);
  return { customers, ledger, products };
}

const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);

/** Clientes y saldos. Saldo en MRU (entero; > 0 = el cliente debe). Los clientes no tienen estado de archivado ni fecha de alta. */
export function customersCsv(d: ExportData, h: ExportHeaders["customers"]): string {
  const rows = [...d.customers].sort(byName).map((c) => [
    toCsvCell(c.name),
    toCsvCell(c.phone, { text: true }),
    toCsvCell(c.balance),
    toCsvCell(dateTimeStamp(c.updatedAt)),
  ]);
  return toCsv([h.name, h.phone, h.balance, h.updated], rows);
}

/**
 * Pagos Bankily (abonos con método bankily), del más reciente al más antiguo.
 * Estado = código (`pending_verification` | `verified` | `rejected`); motivo = código del rechazo, o el error del
 * servidor (p. ej. `duplicate_payment_ref`) cuando no se aceptó.
 */
export function bankilyCsv(d: ExportData, h: ExportHeaders["payments"]): string {
  const customers = new Map(d.customers.map((c) => [c.id, c]));
  const rows = d.ledger
    .filter((e) => e.kind === "payment" && e.method === "bankily")
    .sort((a, b) => b.createdAt - a.createdAt)
    .map((e) => {
      const c = customers.get(e.customerId);
      const status = entryStatus(e);
      return [
        toCsvCell(dateTimeStamp(e.createdAt)),
        toCsvCell(c?.name ?? ""),
        toCsvCell(c?.phone ?? "", { text: true }),
        toCsvCell(e.amount),
        toCsvCell(e.referenceCode ?? "", { text: true }),
        toCsvCell(status),
        toCsvCell(status === "rejected" ? (e.rejectReason ?? e.syncError ?? "") : ""),
      ];
    });
  return toCsv([h.date, h.customer, h.phone, h.amount, h.ref, h.status, h.reason], rows);
}

/** Productos: precio en MRU, stock (vacío = sin control) y estado `active` | `archived`. */
export function productsCsv(d: ExportData, h: ExportHeaders["products"]): string {
  const rows = [...d.products].sort(byName).map((p) => [
    toCsvCell(p.name),
    toCsvCell(p.price),
    toCsvCell(p.stock),
    toCsvCell(p.active ? "active" : "archived"),
    toCsvCell(dateTimeStamp(p.updatedAt)),
  ]);
  return toCsv([h.name, h.price, h.stock, h.status, h.updated], rows);
}
