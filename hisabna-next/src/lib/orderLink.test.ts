import { describe, expect, it } from "vitest";
import { getDictionary } from "@/i18n/dictionaries";
import { buildCatalogLink, buildOrderMessage, buildOrderWhatsAppUrl, decodeCatalogSnapshot, parseOrderMessage, toB64Url, type CatalogSnapshot } from "./orderLink";

const snap: CatalogSnapshot = { v: 1, n: "Tienda Ñandú ☕ متجر", p: "22244010203", i: [["p1", "Arroz 1kg", 600, 5], ["p2", "ماء", 100, null]] };

describe("enlace público", () => {
  it("ida y vuelta con Unicode (árabe, tildes, emoji)", () => {
    const link = buildCatalogLink("https://x.test", "ar", snap);
    expect(link.startsWith("https://x.test/ar/order#d=")).toBe(true);
    expect(decodeCatalogSnapshot(new URL(link).hash)).toEqual(snap);
  });

  it("rechaza hashes corruptos o con forma inválida", () => {
    expect(decodeCatalogSnapshot("")).toBeNull();
    expect(decodeCatalogSnapshot("#d=%%%")).toBeNull();
    expect(decodeCatalogSnapshot("#d=" + toB64Url("no es json"))).toBeNull();
    expect(decodeCatalogSnapshot("#d=" + toB64Url(JSON.stringify({ v: 1, n: "x", p: "1", i: [["a", "b", -5, null]] })))).toBeNull();
    expect(decodeCatalogSnapshot("#d=" + toB64Url(JSON.stringify({ v: 2, n: "x", p: "1", i: [] })))).toBeNull();
  });
});

describe("mensaje de pedido", () => {
  const lines = [{ productId: "p1", name: "Arroz 1kg", price: 600, qty: 2 }];
  for (const locale of ["es", "fr", "ar"] as const) {
    it(`se puede importar de vuelta (${locale})`, () => {
      const t = getDictionary(locale).pages.publicOrder;
      const msg = buildOrderMessage({ shopName: "Tienda", buyerName: "Mohamed", buyerPhone: "22244010203", lines }, locale, t);
      expect(msg).toContain("Mohamed");
      expect(parseOrderMessage(msg)).toEqual({ buyerName: "Mohamed", buyerPhone: "22244010203", lines });
    });
  }

  it("en árabe aísla cifras con LRI…PDI", () => {
    const t = getDictionary("ar").pages.publicOrder;
    const msg = buildOrderMessage({ shopName: "متجر", buyerName: "محمد", buyerPhone: "22244010203", lines }, "ar", t);
    expect(msg).toMatch(/\u2066[^\u2069]*MRU\u2069/);
  });

  it("el id del pedido viaja en el código y se descarta si es sospechoso", () => {
    const t = getDictionary("es").pages.publicOrder;
    const base = { shopName: "T", buyerName: "M", buyerPhone: "22244010203", lines };
    const ok = buildOrderMessage({ ...base, orderId: "3f2c9a10-aaaa-bbbb-cccc-000000000001" }, "es", t);
    expect(parseOrderMessage(ok)?.sourceId).toBe("3f2c9a10-aaaa-bbbb-cccc-000000000001");
    const bad = buildOrderMessage({ ...base, orderId: "<script>x</script>" }, "es", t);
    expect(parseOrderMessage(bad)).not.toHaveProperty("sourceId");
  });

  it("parseOrderMessage devuelve null sin código válido", () => {
    expect(parseOrderMessage("hola")).toBeNull();
    expect(parseOrderMessage("HSB1:" + toB64Url('{"b":1}'))).toBeNull();
  });

  it("la URL de WhatsApp apunta al comercio y codifica el texto", () => {
    const url = buildOrderWhatsAppUrl("22244010203", "a b\n&c");
    expect(url).toBe("https://wa.me/22244010203?text=a%20b%0A%26c");
  });
});
