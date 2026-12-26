import { describe, expect, it } from "vitest";
import type { LocalLedgerEntry } from "./offline/db";
import { applyPaymentFilter, applyStatusFilter, isBankilyPending, makePaymentMatcher, statusCounts } from "./paymentFilter";

const e = (id: string, o: Partial<LocalLedgerEntry>): LocalLedgerEntry => ({
  id,
  clientTxId: id,
  customerId: "c",
  kind: "payment",
  amount: 100,
  note: "",
  createdAt: 1,
  syncStatus: "pending",
  ...o,
});

describe("filtro Bankily pendientes", () => {
  const list = [
    e("a", { method: "bankily", status: "pending_verification" }),
    e("b", { method: "bankily", status: "verified" }),
    e("c", { method: "bankily", status: "rejected" }),
    e("d", { method: "masrvi", status: "pending_verification" }),
    e("f", { method: "bankily" }), // sin status = verificado (datos antiguos)
    e("g", { kind: "debt", method: "bankily", status: "pending_verification" }),
  ];

  it("solo bankily + pending_verification", () => {
    expect(applyPaymentFilter(list, "bankily_pending").map((x) => x.id)).toEqual(["a"]);
    expect(list.filter(isBankilyPending)).toHaveLength(1);
  });

  it("'all' no filtra", () => {
    expect(applyPaymentFilter(list, "all")).toHaveLength(list.length);
  });
});

describe("filtros por estado y buscador", () => {
  const list = [
    e("a", { method: "bankily", status: "pending_verification", referenceCode: "AB12CD" }),
    e("b", { method: "bankily", status: "verified", referenceCode: "ZZ99" }),
    e("c", { method: "masrvi", status: "rejected" }),
    e("d", { method: "bankily" }), // sin status = verificado
  ];
  it("filtra y cuenta por estado", () => {
    expect(applyStatusFilter(list, "verified").map((x) => x.id)).toEqual(["b", "d"]);
    expect(applyStatusFilter(list, "all")).toHaveLength(4);
    expect(statusCounts(list)).toEqual({ pending_verification: 1, verified: 2, rejected: 1, all: 4 });
  });
  it("busca por referencia (parcial, sin espacios ni mayúsculas), cliente y teléfono", () => {
    const ana = { name: "Fátima Mint Ahmed", phone: "22244010203" };
    const m = (q: string, en = list[0]!, c: typeof ana | undefined = ana) => makePaymentMatcher(q)(en, c);
    expect(m("ab 12")).toBe(true);
    expect(m("cd")).toBe(true);
    expect(m("fatima ahmed")).toBe(true);
    expect(m("0102")).toBe(true);
    expect(m("zzz")).toBe(false);
    expect(m("")).toBe(true);
    expect(m("ab12", list[1]!, undefined)).toBe(false);
  });
});
