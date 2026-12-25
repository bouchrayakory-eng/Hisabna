import { localeMeta, type Locale } from "@/i18n/config";
import type { AccountsStrings } from "@/i18n/dictionaries";
import { isolateLtr } from "./bidi";
import { digitsOnly, formatMRU } from "./money";
import type { EntryKind, PayMethod } from "./offline/db";

export type ReceiptData = {
  shopName: string;
  customerName: string;
  /** Teléfono del cliente (solo dígitos con prefijo país); destino de wa.me. */
  customerPhone: string;
  createdAt: number;
  kind: EntryKind;
  /** Entero positivo en MRU. */
  amount: number;
  /** Saldos con signo: >0 = el cliente debe. */
  balanceBefore: number;
  balanceAfter: number;
  method?: PayMethod | undefined;
  reference?: string | undefined;
  /** Abono pendiente de verificar: aún no descuenta saldo (balanceAfter == balanceBefore). */
  pendingVerification?: boolean | undefined;
};

export type ReceiptRow = {
  key: string;
  label: string;
  value: string;
  /** Cifras, fechas, teléfonos y códigos: se aíslan como LTR dentro de texto RTL. */
  ltr: boolean;
  strong?: boolean;
};

function formatDate(ts: number, locale: Locale): string {
  return new Intl.DateTimeFormat(localeMeta[locale].numberLocale, {
    dateStyle: "short",
    timeStyle: "short",
  }).format(ts);
}

/** Fuente única del contenido del ticket: la vista previa y el texto salen de aquí. */
export function buildReceiptRows(data: ReceiptData, locale: Locale, t: AccountsStrings): ReceiptRow[] {
  const r = t.receipt;
  const money = (n: number) => formatMRU(n, locale);
  const rows: ReceiptRow[] = [
    { key: "date", label: r.date, value: formatDate(data.createdAt, locale), ltr: true },
    { key: "customer", label: r.customer, value: data.customerName, ltr: false },
    { key: "type", label: r.type, value: data.kind === "debt" ? t.debt : t.payment, ltr: false, strong: true },
    { key: "amount", label: r.amount, value: money(data.amount), ltr: true, strong: true },
    { key: "before", label: r.previousBalance, value: money(data.balanceBefore), ltr: true },
    { key: "after", label: r.newBalance, value: money(data.balanceAfter), ltr: true, strong: true },
  ];
  if (data.method) rows.push({ key: "method", label: r.method, value: t.methods[data.method], ltr: false });
  const ref = data.reference?.trim();
  if (ref) rows.push({ key: "reference", label: r.reference, value: ref, ltr: true });
  if (data.pendingVerification) {
    rows.push({ key: "status", label: r.status, value: t.payments.status.pending_verification, ltr: false, strong: true });
  }
  return rows;
}

/** Texto plano del recibo, listo para WhatsApp (negrita con *…*). */
export function buildReceiptText(data: ReceiptData, locale: Locale, t: AccountsStrings): string {
  const rtl = localeMeta[locale].dir === "rtl";
  const rows = buildReceiptRows(data, locale, t).map((row) => {
    const v = rtl && row.ltr ? isolateLtr(row.value) : row.value;
    return `${row.label}: ${row.strong ? `*${v}*` : v}`;
  });
  return [`*${data.shopName}*`, t.receipt.title, "", ...rows, "", t.receipt.thanks].join("\n");
}

/** Enlace wa.me al cliente con el recibo ya redactado. El usuario confirma el envío en WhatsApp. */
export function buildWhatsAppReceiptUrl(data: ReceiptData, locale: Locale, t: AccountsStrings): string {
  const phone = digitsOnly(data.customerPhone);
  return `https://wa.me/${phone}?text=${encodeURIComponent(buildReceiptText(data, locale, t))}`;
}
