import { isolateLtr } from "./bidi";
import { localeMeta, type Locale } from "@/i18n/config";
import type { PublicOrderStrings } from "@/i18n/dictionaries";
import type { OrderLine } from "./offline/db";
import { formatMRU, normalizePhone } from "./money";

/** Catálogo que viaja dentro del enlace (sin backend): [id, nombre, precio, stock|null]. */
export type CatalogSnapshot = {
  v: 1;
  /** Nombre del comercio. */
  n: string;
  /** WhatsApp del comercio (destino del pedido), solo dígitos. */
  p: string;
  /** Bankily de la tienda (solo dígitos); opcional. */
  b?: string;
  i: [string, string, number, number | null][];
};

export function toB64Url(s: string): string {
  let bin = "";
  new TextEncoder().encode(s).forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromB64Url(s: string): string {
  const b64 = s.replace(/-/g, "+").replace(/_/g, "/");
  const bin = atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4));
  return new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)));
}

export function buildCatalogLink(origin: string, locale: Locale, snap: CatalogSnapshot): string {
  return `${origin}/${locale}/order#d=${toB64Url(JSON.stringify(snap))}`;
}

/** Valida estrictamente: el enlace es entrada no confiable. */
export function decodeCatalogSnapshot(hash: string): CatalogSnapshot | null {
  const m = /^#?d=([A-Za-z0-9_-]+)$/.exec(hash);
  if (!m?.[1]) return null;
  try {
    const raw: unknown = JSON.parse(fromB64Url(m[1]));
    if (typeof raw !== "object" || raw === null) return null;
    const o = raw as Record<string, unknown>;
    if (o.v !== 1 || typeof o.n !== "string" || typeof o.p !== "string" || !Array.isArray(o.i)) return null;
    const items: CatalogSnapshot["i"] = [];
    for (const it of o.i.slice(0, 200)) {
      if (!Array.isArray(it) || it.length !== 4) return null;
      const [id, name, price, stock] = it as unknown[];
      if (typeof id !== "string" || typeof name !== "string") return null;
      if (!Number.isSafeInteger(price) || (price as number) <= 0) return null;
      if (stock !== null && (!Number.isSafeInteger(stock) || (stock as number) < 0)) return null;
      items.push([id, name, price as number, stock as number | null]);
    }
    const b = typeof o.b === "string" ? o.b.replace(/\D/g, "").slice(0, 15) : "";
    return { v: 1, n: o.n.slice(0, 80), p: o.p.replace(/\D/g, "").slice(0, 15), ...(b ? { b } : {}), i: items };
  } catch {
    return null;
  }
}

export type OrderMessageInput = {
  shopName: string;
  buyerName: string;
  buyerPhone: string;
  lines: OrderLine[];
  /** Identificador del pedido: el comercio lo usa para no importar dos veces el mismo mensaje. */
  orderId?: string | undefined;
  /** bankily_phone de la tienda activa; si falta o es inválido se omite la línea de pago. */
  bankilyPhone?: string | undefined;
};

/** Ids aceptados en el código: cortos y sin caracteres raros (entrada no confiable). */
const SOURCE_ID = /^[A-Za-z0-9-]{8,64}$/;

const MARK = "HSB1:";

/**
 * Mensaje estructurado: parte legible para humanos + una línea final con código
 * (HSB1:…) que /orders puede importar sin depender del texto traducido.
 */
export function buildOrderMessage(input: OrderMessageInput, locale: Locale, t: PublicOrderStrings): string {
  const rtl = localeMeta[locale].dir === "rtl";
  const num = (s: string) => (rtl ? isolateLtr(s) : s);
  const total = input.lines.reduce((s, l) => s + l.price * l.qty, 0);
  const lines = input.lines.map((l) => `• ${num(`${l.qty} ×`)} ${l.name} — ${num(formatMRU(l.price * l.qty, locale))}`);
  const code = toB64Url(
    JSON.stringify({
      b: input.buyerName,
      t: input.buyerPhone,
      l: input.lines.map((l) => [l.productId, l.name, l.price, l.qty]),
      ...(input.orderId ? { o: input.orderId } : {}),
    }),
  );
  const bankily = input.bankilyPhone ? normalizePhone(input.bankilyPhone) : null;
  return [
    `*${t.messageTitle} · ${input.shopName}*`,
    `${t.name}: ${input.buyerName}`,
    `${t.phone}: ${num(input.buyerPhone)}`,
    "",
    ...lines,
    "",
    `*${t.total}: ${num(formatMRU(total, locale))}*`,
    ...(bankily ? [t.bankilyPay.replace("{phone}", num(`+${bankily}`))] : []),
    "",
    MARK + code,
  ].join("\n");
}

export function buildOrderWhatsAppUrl(shopPhone: string, message: string): string {
  return `https://wa.me/${shopPhone}?text=${encodeURIComponent(message)}`;
}

export type ParsedOrder = { buyerName: string; buyerPhone: string; lines: OrderLine[]; sourceId?: string };

/** Extrae el pedido de un mensaje pegado. null si no hay código válido. */
export function parseOrderMessage(text: string): ParsedOrder | null {
  const m = /HSB1:([A-Za-z0-9_-]+)/.exec(text);
  if (!m?.[1]) return null;
  try {
    const raw: unknown = JSON.parse(fromB64Url(m[1]));
    if (typeof raw !== "object" || raw === null) return null;
    const o = raw as Record<string, unknown>;
    if (typeof o.b !== "string" || typeof o.t !== "string" || !Array.isArray(o.l)) return null;
    const lines: OrderLine[] = [];
    for (const l of o.l.slice(0, 200)) {
      if (!Array.isArray(l) || l.length !== 4) return null;
      const [productId, name, price, qty] = l as unknown[];
      if (typeof productId !== "string" || typeof name !== "string") return null;
      if (!Number.isSafeInteger(price) || !Number.isSafeInteger(qty)) return null;
      lines.push({ productId, name, price: price as number, qty: qty as number });
    }
    const sourceId = typeof o.o === "string" && SOURCE_ID.test(o.o) ? o.o : undefined;
    return { buyerName: o.b, buyerPhone: o.t, lines, ...(sourceId ? { sourceId } : {}) };
  } catch {
    return null;
  }
}
