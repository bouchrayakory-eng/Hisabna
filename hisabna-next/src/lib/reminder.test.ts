import { describe, expect, it } from "vitest";
import { getDictionary } from "@/i18n/dictionaries";
import { buildReminderText, buildWhatsAppReminderUrl, type ReminderData } from "./reminder";

const base: ReminderData = { shopName: "Tienda", customerName: "Ali", customerPhone: "+222 40 10-20 30", balance: 1500 };
const tr = (l: "es" | "fr" | "ar") => getDictionary(l).pages.accounts.reminder;

describe("recordatorio por WhatsApp", () => {
  it("normaliza el teléfono del cliente y añade el prefijo 222", () => {
    expect(buildWhatsAppReminderUrl(base, "es", tr("es"))).toMatch(/^https:\/\/wa\.me\/22240102030\?text=/);
    expect(buildWhatsAppReminderUrl({ ...base, customerPhone: "40 10 20 30" }, "es", tr("es"))).toMatch(/wa\.me\/22240102030\?/);
  });

  it("sin saldo pendiente o con teléfono inválido no hay enlace", () => {
    expect(buildWhatsAppReminderUrl({ ...base, balance: 0 }, "es", tr("es"))).toBeNull();
    expect(buildWhatsAppReminderUrl({ ...base, customerPhone: "" }, "es", tr("es"))).toBeNull();
  });

  it("incluye bankily_phone solo si existe, aislado en LTR en árabe", () => {
    expect(buildReminderText(base, "fr", tr("fr"))).not.toContain("Bankily");
    expect(buildReminderText({ ...base, bankilyPhone: "41 11 22 33" }, "es", tr("es"))).toContain("Bankily al +22241112233");
    expect(buildReminderText({ ...base, bankilyPhone: "41 11 22 33" }, "ar", tr("ar"))).toContain("\u2066+22241112233\u2069");
  });
});
