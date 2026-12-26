"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { MoneyText } from "@/components/MoneyText";
import type { Locale } from "@/i18n/config";
import type { AccountsStrings } from "@/i18n/dictionaries";
import { PAY_METHODS, type EntryKind, type LocalCustomer, type PayMethod } from "@/lib/offline/db";
import { RecordLedgerError, recordLedgerEntry } from "@/lib/offline/ledger";
import { digitsOnly, parseAmount } from "@/lib/money";
import { useShopSettings } from "@/lib/offline/settings";
import type { ReceiptData } from "@/lib/receipt";
import { buildWhatsAppReminderUrl } from "@/lib/reminder";
import { CustomerPicker } from "./CustomerPicker";

const MAX_DIGITS = 9;
const KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "00", "0", "⌫"] as const;

type Props = {
  locale: Locale;
  t: AccountsStrings;
  customers: LocalCustomer[];
  initialCustomerId: string | null;
  onClose: () => void;
  /** Se llama tras persistir en local, con los datos para emitir el recibo. */
  onSaved: (receipt: Omit<ReceiptData, "shopName">) => void;
};

function appendDigits(current: string, add: string): string {
  const next = (current + add).replace(/^0+/, "");
  return next.length > MAX_DIGITS ? current : next;
}

/** Bottom sheet de alta de movimiento. Se monta al abrir, así su estado nace limpio. */
export function MovementSheet({ locale, t, customers, initialCustomerId, onClose, onSaved }: Props) {
  const [kind, setKind] = useState<EntryKind>("debt");
  const [digits, setDigits] = useState("");
  const [method, setMethod] = useState<PayMethod>("cash");
  const [reference, setReference] = useState("");
  const [customerId, setCustomerId] = useState<string | null>(initialCustomerId);
  const [picking, setPicking] = useState(initialCustomerId === null);
  // Cliente recién creado/elegido: puede no estar aún en `customers` (la consulta viva llega después).
  const [picked, setPicked] = useState<LocalCustomer | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // El ref bloquea el segundo tap en el mismo tick, antes de que React re-renderice `busy`.
  const lockRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);

  const customer = useMemo(
    () => customers.find((c) => c.id === customerId) ?? (picked?.id === customerId ? picked : null),
    [customers, customerId, picked],
  );

  const { shopName, bankilyPhone } = useShopSettings();
  const reminderUrl = customer
    ? buildWhatsAppReminderUrl(
        { shopName, customerName: customer.name, customerPhone: customer.phone, balance: customer.balance, bankilyPhone },
        locale,
        t.reminder,
      )
    : null;

  const amount = parseAmount(digits);
  const isPayment = kind === "payment";
  const canSave = amount !== null && customer !== null && !busy;

  useEffect(() => {
    dialogRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !lockRef.current) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  function press(key: (typeof KEYS)[number]) {
    setError(null);
    setDigits((d) => (key === "⌫" ? d.slice(0, -1) : appendDigits(d, key)));
  }

  async function save() {
    if (lockRef.current) return;
    if (amount === null) return setError(t.errors.invalid_amount);
    if (customer === null) return setError(t.errors.customer_not_found);
    lockRef.current = true;
    setBusy(true);
    setError(null);
    try {
      const { entry, balance } = await recordLedgerEntry({
        customerId: customer.id,
        kind,
        amount,
        ...(isPayment ? { method } : {}),
        ...(isPayment && method !== "cash" && reference.trim() ? { referenceCode: reference } : {}),
      });
      const pending = entry.status === "pending_verification";
      onSaved({
        customerName: customer.name,
        customerPhone: customer.phone,
        createdAt: entry.createdAt,
        kind,
        amount,
        // Un abono pendiente de verificar no mueve el saldo.
        balanceBefore: pending ? balance : balance - (kind === "debt" ? amount : -amount),
        balanceAfter: balance,
        method: entry.method,
        reference: entry.referenceCode,
        pendingVerification: pending,
      }); // cierra el sheet; el bloqueo se mantiene hasta el desmontaje
    } catch (e) {
      setError(e instanceof RecordLedgerError ? t.errors[e.code] : t.errors.generic);
      lockRef.current = false;
      setBusy(false);
    }
  }

  const accent = isPayment ? "bg-payment" : "bg-debt";

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={() => !busy && onClose()} aria-hidden />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={t.sheetTitle}
        tabIndex={-1}
        className="relative flex max-h-[94dvh] w-full max-w-xl flex-col rounded-t-2xl border-t border-line bg-paper shadow-2xl outline-none"
      >
        <div className="flex items-center justify-between px-4 pb-1 pt-3">
          <h2 className="text-base font-semibold">{t.sheetTitle}</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label={t.close}
            className="-me-2 grid size-11 place-items-center rounded-full text-ink-muted active:bg-bone-strong"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="overflow-y-auto px-4" style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}>
          {/* Tipo */}
          <div role="radiogroup" aria-label={t.kind} className="grid grid-cols-2 gap-1 rounded-card border border-line bg-bone p-1">
            {(["debt", "payment"] as const).map((k) => {
              const active = kind === k;
              return (
                <button
                  key={k}
                  type="button"
                  role="radio"
                  aria-checked={active}
                  onClick={() => setKind(k)}
                  className={`min-h-11 rounded-lg text-sm font-semibold ${
                    active ? `${k === "debt" ? "bg-debt" : "bg-payment"} text-white` : "text-ink-muted active:bg-bone-strong"
                  }`}
                >
                  {t[k]}
                </button>
              );
            })}
          </div>

          {/* Cliente */}
          <div className="mt-3">
            {customer && !picking ? (
              <div className="flex min-h-11 items-center justify-between gap-2 rounded-card border border-line bg-bone px-3">
                <div className="min-w-0 truncate text-sm font-medium">{customer.name}</div>
                <div className="flex shrink-0 items-center gap-2">
                  <MoneyText amount={customer.balance} locale={locale} tone={customer.balance > 0 ? "debt" : "neutral"} className="text-xs" />
                  <button type="button" onClick={() => setPicking(true)} className="min-h-11 px-2 text-sm font-medium underline">
                    {t.changeCustomer}
                  </button>
                </div>
              </div>
            ) : (
              <CustomerPicker
                t={t}
                customers={customers}
                onPick={(c) => {
                  setPicked(c);
                  setCustomerId(c.id);
                  setPicking(false);
                  setError(null);
                }}
              />
            )}
          </div>

          {customer && !picking && reminderUrl && (
            <a
              href={reminderUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-2 flex min-h-11 items-center justify-center rounded-card border border-payment bg-payment-soft text-sm font-semibold text-payment active:opacity-90"
            >
              {t.reminder.button}
            </a>
          )}

          {/* Importe */}
          <label className="mt-3 block text-xs text-ink-muted" htmlFor="mv-amount">
            {t.amount}
          </label>
          <input
            id="mv-amount"
            dir="ltr"
            inputMode="numeric"
            autoComplete="off"
            enterKeyHint="done"
            value={digits === "" ? "" : Number(digits).toLocaleString("en-US")}
            placeholder={t.amountHint}
            onChange={(e) => {
              setError(null);
              setDigits(digitsOnly(e.target.value).replace(/^0+/, "").slice(0, MAX_DIGITS));
            }}
            className="mt-1 h-14 w-full rounded-card border border-line bg-bone px-3 text-end text-3xl font-semibold tabular-nums outline-none"
          />

          {/* Teclado */}
          <div dir="ltr" className="mt-2 grid grid-cols-3 gap-2">
            {KEYS.map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => press(k)}
                aria-label={k === "⌫" ? t.backspace : undefined}
                className="min-h-[52px] touch-manipulation select-none rounded-card border border-line bg-bone text-xl font-medium tabular-nums active:bg-bone-strong"
              >
                {k}
              </button>
            ))}
          </div>

          {/* Método + referencia (solo abonos) */}
          {isPayment && (
            <div className="mt-3">
              <div role="radiogroup" aria-label={t.method} className="grid grid-cols-4 gap-1.5">
                {PAY_METHODS.map((m) => {
                  const active = method === m;
                  return (
                    <button
                      key={m}
                      type="button"
                      role="radio"
                      aria-checked={active}
                      onClick={() => setMethod(m)}
                      className={`min-h-11 truncate rounded-card border px-1 text-[13px] font-medium ${
                        active ? "border-payment bg-payment-soft text-payment" : "border-line bg-bone text-ink-muted active:bg-bone-strong"
                      }`}
                    >
                      {t.methods[m]}
                    </button>
                  );
                })}
              </div>
              {method !== "cash" && (
                <input
                  value={reference}
                  onChange={(e) => {
                    setError(null);
                    setReference(e.target.value);
                  }}
                  placeholder={t.referenceOptional}
                  aria-label={t.reference}
                  dir="ltr"
                  autoComplete="off"
                  maxLength={64}
                  className="mt-2 h-11 w-full rounded-card border border-line bg-bone px-3 text-base uppercase outline-none"
                />
              )}
              {method !== "cash" && <p className="mt-1.5 text-xs text-ink-muted">{t.payments.pendingNote}</p>}
            </div>
          )}

          <p role="alert" className="min-h-5 pt-2 text-sm text-debt">
            {error}
          </p>

          <button
            type="button"
            onClick={save}
            disabled={!canSave}
            aria-busy={busy}
            className={`mt-1 flex min-h-[52px] w-full items-center justify-center gap-2 rounded-card text-base font-semibold text-white disabled:opacity-40 ${accent}`}
          >
            {busy ? t.saving : t.save}
            {amount !== null && !busy && <MoneyText amount={amount} locale={locale} className="!text-white" />}
          </button>
        </div>
      </div>
    </div>
  );
}
