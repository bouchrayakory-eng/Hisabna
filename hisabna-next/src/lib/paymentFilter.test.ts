import { describe, expect, it } from "vitest";
import type { LocalLedgerEntry } from "./offline/db";
import { applyPaymentFilter, isBankilyPending } from "./paymentFilter";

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
