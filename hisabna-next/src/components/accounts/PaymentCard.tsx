"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { MoneyText } from "@/components/MoneyText";
import { StatusBadge, type BadgeTone } from "@/components/ui/StatusBadge";
import { localeMeta, type Locale } from "@/i18n/config";
import type { AccountsStrings } from "@/i18n/dictionaries";
import { copyText } from "@/lib/clipboard";
import { entryStatus, type LocalLedgerEntry, type PaymentStatus } from "@/lib/offline/db";
import { formatRelative } from "@/lib/relativeTime";

const badgeTone: Record<PaymentStatus, BadgeTone> = { pending_verification: "pending", verified: "ok", rejected: "rejected" };
const accent: Record<PaymentStatus, string> = {
  pending_verification: "border-s-4 border-s-amber",
  verified: "",
  rejected: "",
};

type Props = {
  locale: Locale;
  t: AccountsStrings;
  entry: LocalLedgerEntry;
  customerName: string;
  /** Epoch ms "actual" (se refresca cada minuto en la lista). */
  now: number;
  busy: boolean;
  /** Mensaje de error/sincronización ya traducido. */
  message: string | null;
  /** El mensaje es un aviso de sincronización (se le añade la referencia afectada). */
  syncMessage: boolean;
  /** Hay un registro de auditoría local de este pago (rechazado). */
  hasAudit: boolean;
  onVerify: () => void;
  onReject: () => void;
  /** Devuelve true si se guardó (cierra el editor). */
  onSaveRef: (value: string) => Promise<boolean>;
};

/**
 * Tarjeta de pago pensada para el mostrador: cliente + importe arriba, estado + hora, y la referencia.
 * Solo los pendientes tienen acciones; verificados y rechazados son de solo lectura.
 */
export function PaymentCard({ locale, t, entry: e, customerName, now, busy, message, syncMessage, hasAudit, onVerify, onReject, onSaveRef }: Props) {
  const p = t.payments;
  const status = entryStatus(e);
  const pending = status === "pending_verification";
  const numberLocale = localeMeta[locale].numberLocale;
  const [copied, setCopied] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);

  useEffect(() => {
    if (!copied) return;
    const id = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(id);
  }, [copied]);

  const when = (ts: number) => (
    <time dateTime={new Date(ts).toISOString()} title={new Date(ts).toLocaleString(numberLocale)} className="tabular-nums">
      {formatRelative(ts, now, numberLocale)}
    </time>
  );
  const decided = e.verifiedAt !== undefined ? when(e.verifiedAt) : null;

  return (
    <li className={`rounded-card border border-line bg-bone px-3 py-3 ${accent[status]}`}>
      {/* 1 · quién y cuánto */}
      <div className="flex items-start justify-between gap-3">
        <bdi className="min-w-0 truncate text-base font-semibold leading-tight">{customerName}</bdi>
        <MoneyText amount={e.amount} locale={locale} tone={status === "verified" ? "payment" : "neutral"} className="shrink-0 text-lg font-bold" />
      </div>

      {/* 2 · estado y cuándo */}
      <p className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-ink-muted">
        <StatusBadge tone={badgeTone[status]}>{p.status[status]}</StatusBadge>
        {e.method && <span>{t.methods[e.method]}</span>}
        <span aria-hidden>·</span>
        {when(e.createdAt)}
      </p>

      {/* 3 · referencia (siempre LTR) + copiar */}
      <div className="mt-2 flex items-center justify-between gap-2 rounded-card bg-paper px-3">
        {editing === null ? (
          <>
            {e.referenceCode ? (
              <span dir="ltr" className="min-w-0 truncate font-mono text-sm font-semibold tracking-wide [unicode-bidi:isolate]">
                {e.referenceCode}
              </span>
            ) : (
              <span className="text-sm text-ink-muted">{t.payments.verifyNoRef}</span>
            )}
            <span className="flex shrink-0 items-center">
              {pending && (
                <button type="button" disabled={busy} onClick={() => setEditing(e.referenceCode ?? "")} className="min-h-11 px-2 text-xs underline underline-offset-2 disabled:opacity-40">
                  {p.editRef}
                </button>
              )}
              {e.referenceCode && (
                <button
                  type="button"
                  onClick={async () => setCopied(await copyText(e.referenceCode!))}
                  aria-label={copied ? p.copied : p.copyRef}
                  className="grid size-11 place-items-center rounded-full text-ink-muted active:bg-bone-strong"
                >
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.75} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    {copied ? <path d="m6 12 4 4 8-8" /> : <path d="M9 9h10v11H9V9Zm-4 6V4h10" />}
                  </svg>
                  <span role="status" className="sr-only">
                    {copied ? p.copied : ""}
                  </span>
                </button>
              )}
            </span>
          </>
        ) : (
          <div className="flex w-full gap-2 py-1.5">
            <input
              dir="ltr"
              value={editing}
              onChange={(ev) => setEditing(ev.target.value)}
              aria-label={p.refLabel}
              autoComplete="off"
              maxLength={64}
              className="h-11 min-w-0 flex-1 rounded-card border border-line bg-bone px-3 font-mono text-sm uppercase outline-none"
            />
            <button
              type="button"
              disabled={busy}
              onClick={async () => {
                if (await onSaveRef(editing)) setEditing(null);
              }}
              className="min-h-11 rounded-card bg-primary px-3 text-sm font-semibold text-primary-ink disabled:opacity-40"
            >
              {p.saveRef}
            </button>
            <button type="button" onClick={() => setEditing(null)} className="min-h-11 px-1 text-sm underline">
              {p.cancel}
            </button>
          </div>
        )}
      </div>

      {/* Acciones: solo pendientes. Verificar es la principal y ancha; Rechazar, pequeña y al otro extremo. */}
      {pending && editing === null && (
        <div className="mt-3 flex items-stretch gap-4">
          <button
            type="button"
            disabled={busy}
            onClick={onReject}
            className="min-h-12 shrink-0 rounded-card border border-line bg-paper px-4 text-sm font-medium text-ink-muted active:bg-bone-strong disabled:opacity-40"
          >
            {p.rejectShort}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={onVerify}
            className="min-h-12 min-w-0 flex-1 rounded-card bg-payment px-3 text-sm font-semibold text-white active:opacity-90 disabled:opacity-40"
          >
            {p.verifyPayment}
          </button>
        </div>
      )}

      {/* Solo lectura: quién/cuándo decidió, motivo y rastro de auditoría. */}
      {status === "verified" && decided && <p className="mt-2 text-xs text-ink-muted">{p.verifiedOn.replace("{when}", "")}{decided}</p>}
      {status === "rejected" && (
        <div className="mt-2 space-y-0.5 text-xs text-ink-muted">
          {decided && (
            <p>
              {p.rejectedOn.replace("{when}", "")}
              {decided}
            </p>
          )}
          {e.rejectReason && (
            <p>
              {p.rejectReasonLabel}: <span className="font-medium text-ink">{p.reasons[e.rejectReason]}</span>
            </p>
          )}
          {hasAudit && (
            <Link href={`/${locale}/audit`} className="inline-flex min-h-11 items-center underline underline-offset-2">
              {p.auditTrail}
            </Link>
          )}
        </div>
      )}

      {message && (
        <p role="alert" className="mt-1.5 text-xs text-debt">
          {message}
          {syncMessage && e.referenceCode && (
            <>
              {" "}
              <bdi dir="ltr" className="font-mono font-semibold">
                {e.referenceCode}
              </bdi>
            </>
          )}
        </p>
      )}
    </li>
  );
}
