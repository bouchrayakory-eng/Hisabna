import { describe, expect, it } from "vitest";
import { bankilyCsv, customersCsv, productsCsv, type ExportData, type ExportHeaders } from "./export";

const H: ExportHeaders = {
  customers: { name: "Nombre", phone: "Teléfono", balance: "Saldo (MRU)", updated: "Actualizado" },
  payments: { date: "Fecha", customer: "Cliente", phone: "Teléfono", amount: "Importe (MRU)", ref: "payment_ref", status: "Estado", reason: "Motivo" },
  products: { name: "Nombre", price: "Precio (MRU)", stock: "Stock", status: "Estado", updated: "Actualizado" },
};
const T = new Date(2026, 11, 30, 10, 0).getTime();
const lines = (csv: string) => csv.replace(/^\uFEFF/, "").trimEnd().split("\r\n");

const data: ExportData = {
  customers: [
    { id: "c2", name: "Zaida", phone: "", balance: 0, updatedAt: T },
    { id: "c1", name: 'Ana "la" Gómez', phone: "22244010203", balance: 1500, updatedAt: T },
  ],
  products: [
    { id: "p1", name: "Té", price: 400, stock: null, active: true, updatedAt: T },
    { id: "p2", name: "Arroz", price: 600, stock: 5, active: false, updatedAt: T },
  ],
  ledger: [
    { id: "l1", clientTxId: "t1", customerId: "c1", kind: "payment", amount: 500, method: "bankily", referenceCode: "AB123", note: "", createdAt: T, syncStatus: "synced", status: "verified" },
    { id: "l2", clientTxId: "t2", customerId: "c1", kind: "payment", amount: 300, method: "bankily", referenceCode: "000123456", note: "", createdAt: T + 1000, syncStatus: "synced", status: "rejected", rejectReason: "wrong_ref" },
    { id: "l3", clientTxId: "t3", customerId: "c1", kind: "payment", amount: 100, method: "cash", note: "", createdAt: T, syncStatus: "pending" },
    { id: "l4", clientTxId: "t4", customerId: "c1", kind: "debt", amount: 900, note: "", createdAt: T, syncStatus: "pending" },
    { id: "l5", clientTxId: "t5", customerId: "c2", kind: "payment", amount: 200, method: "bankily", referenceCode: "XY9", note: "", createdAt: T - 5000, syncStatus: "needs_review", status: "pending_verification" },
  ],
};

describe("exportaciones CSV", () => {
  it("clientes: orden por nombre, comillas escapadas, saldo numérico", () => {
    const l = lines(customersCsv(data, H.customers));
    expect(l[0]).toBe("Nombre,Teléfono,Saldo (MRU),Actualizado");
    expect(l[1]).toBe("\"Ana \"\"la\"\" Gómez\",22244010203,1500,2026-12-30 10:00");
    expect(l[2]).toBe("Zaida,,0,2026-12-30 10:00");
  });

  it("Bankily: solo abonos bankily, más recientes primero, estado y motivo en código", () => {
    const l = lines(bankilyCsv(data, H.payments));
    expect(l).toHaveLength(4); // cabecera + 3 (se excluyen efectivo y deuda)
    expect(l[1]).toBe('2026-12-30 10:00,"Ana ""la"" Gómez",22244010203,300,="000123456",rejected,wrong_ref');
    expect(l[2]).toBe('2026-12-30 10:00,"Ana ""la"" Gómez",22244010203,500,AB123,verified,');
    expect(l[3]).toBe("2026-12-30 09:59,Zaida,,200,XY9,pending_verification,");
  });

  it("productos: activo/archivado y stock vacío = sin control", () => {
    const l = lines(productsCsv(data, H.products));
    expect(l[1]).toBe("Arroz,600,5,archived,2026-12-30 10:00");
    expect(l[2]).toBe("Té,400,,active,2026-12-30 10:00");
  });

  it("todo archivo lleva BOM", () => {
    for (const csv of [customersCsv(data, H.customers), bankilyCsv(data, H.payments), productsCsv(data, H.products)]) expect(csv.charCodeAt(0)).toBe(0xfeff);
  });
});
