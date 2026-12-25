import { localeMeta, type Locale } from "@/i18n/config";
import type { ReminderStrings } from "@/i18n/dictionaries";
import { isolateLtr } from "./bidi";
import { formatMRU, normalizePhone } from "./money";

export type ReminderData = {
  shopName: string;
  customerName: string;
  /** Teléfono del cliente tal como esté guardado (se normaliza aquí). */
  customerPhone: string;
  /** Saldo con signo: solo tiene sentido recordar si > 0. */
  balance: number;
  /** bankily_phone de la tienda activa; vacío si no existe. */
  bankilyPhone?: string | undefined;
};

const fill = (tpl: string, vars: Record<string, string>): string => tpl.replace(/\{(\w+)\}/g, (_, k: string) => vars[k] ?? "");

/** Mensaje de recordatorio. Cifras y teléfonos se aíslan como LTR dentro de texto RTL. */
export function buildReminderText(data: ReminderData, locale: Locale, t: ReminderStrings): string {
  const rtl = localeMeta[locale].dir === "rtl";
  const ltr = (s: string) => (rtl ? isolateLtr(s) : s);
  const parts = [
    fill(t.message, { name: data.customerName, amount: ltr(formatMRU(data.balance, locale)), shop: data.shopName }),
  ];
  const bankily = data.bankilyPhone ? normalizePhone(data.bankilyPhone) : null;
  if (bankily) parts.push(fill(t.bankily, { phone: ltr(`+${bankily}`) }));
  return parts.join(" ");
}

/** wa.me al cliente, o null si no hay saldo pendiente o el teléfono no es válido. */
export function buildWhatsAppReminderUrl(data: ReminderData, locale: Locale, t: ReminderStrings): string | null {
  if (data.balance <= 0) return null;
  const phone = normalizePhone(data.customerPhone);
  if (phone === null) return null;
  return `https://wa.me/${phone}?text=${encodeURIComponent(buildReminderText(data, locale, t))}`;
}
