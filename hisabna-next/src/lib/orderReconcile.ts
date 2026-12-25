import type { LocalProduct, OrderLine } from "./offline/db";

export type LineStatus = "ok" | "missing" | "archived";

export type ReconciledLine = {
  /** Línea final: con producto en catálogo, mandan SU nombre y SU precio. */
  line: OrderLine;
  /** Precio unitario que traía el mensaje (no confiable). */
  payloadPrice: number;
  status: LineStatus;
  /** true si el precio del catálogo difiere del del mensaje. */
  priceChanged: boolean;
};

export type Reconciliation = {
  lines: ReconciledLine[];
  /** Total con precios del catálogo (el que se registra). */
  total: number;
  /** Total según el mensaje, solo para mostrar la diferencia. */
  payloadTotal: number;
  /** total - payloadTotal (negativo: el cliente pedía pagar de más). */
  difference: number;
  /** Líneas con precio distinto. */
  changes: ReconciledLine[];
  /** Líneas ausentes del catálogo o archivadas: exigen revisión antes de confirmar. */
  warnings: ReconciledLine[];
  needsReview: boolean;
};

/**
 * Recalcula el pedido contra el catálogo de la tienda activa. El payload HSB1 lo controla el
 * comprador: si el producto existe (aunque esté archivado) se usa el precio del catálogo.
 * Si no existe no hay nada con qué contrastar: se conserva el importe del mensaje y se avisa.
 */
export function reconcileOrder(lines: readonly OrderLine[], products: readonly LocalProduct[]): Reconciliation {
  const byId = new Map(products.map((p) => [p.id, p]));
  const out: ReconciledLine[] = lines.map((l) => {
    const p = byId.get(l.productId);
    if (!p) return { line: l, payloadPrice: l.price, status: "missing", priceChanged: false };
    return {
      line: { productId: p.id, name: p.name, price: p.price, qty: l.qty },
      payloadPrice: l.price,
      status: p.active ? "ok" : "archived",
      priceChanged: p.price !== l.price,
    };
  });
  const total = out.reduce((s, r) => s + r.line.price * r.line.qty, 0);
  const payloadTotal = out.reduce((s, r) => s + r.payloadPrice * r.line.qty, 0);
  const warnings = out.filter((r) => r.status !== "ok");
  return {
    lines: out,
    total,
    payloadTotal,
    difference: total - payloadTotal,
    changes: out.filter((r) => r.priceChanged),
    warnings,
    needsReview: warnings.length > 0,
  };
}
