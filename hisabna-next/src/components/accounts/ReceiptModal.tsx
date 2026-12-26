"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { Locale } from "@/i18n/config";
import type { AccountsStrings } from "@/i18n/dictionaries";
import { buildReceiptRows, buildReceiptText, buildWhatsAppReceiptUrl, type ReceiptData } from "@/lib/receipt";

type Props = {
  locale: Locale;
  t: AccountsStrings;
  data: ReceiptData;
  onClose: () => void;
};

async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    // Contextos sin Clipboard API (http, WebViews antiguos): plan B con textarea temporal.
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.cssText = "position:fixed;opacity:0;top:0";
    document.body.appendChild(ta);
    ta.select();
    try {
      return document.execCommand("copy");
    } finally {
      ta.remove();
    }
  }
}

/** Vista previa tipo ticket térmico + acciones de compartir (copiar / WhatsApp). */
export function ReceiptModal({ locale, t, data, onClose }: Props) {
  const r = t.receipt;
  const rows = useMemo(() => buildReceiptRows(data, locale, t), [data, locale, t]);
  const text = useMemo(() => buildReceiptText(data, locale, t), [data, locale, t]);
  const waUrl = useMemo(() => buildWhatsAppReceiptUrl(data, locale, t), [data, locale, t]);
  const [copy, setCopy] = useState<"idle" | "ok" | "fail">("idle");
  const dialogRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    dialogRef.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  useEffect(() => {
    if (copy === "idle") return;
    const id = setTimeout(() => setCopy("idle"), 2000);
    return () => clearTimeout(id);
  }, [copy]);

  async function onCopy() {
    setCopy((await copyToClipboard(text)) ? "ok" : "fail");
  }

  return (
    <div className="fixed inset-0 z-40 flex items-end justify-center sm:items-center">
      <div className="absolute inset-0 bg-black/50" onClick={onClose} aria-hidden />
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-label={r.title}
        tabIndex={-1}
        className="relative flex max-h-[94dvh] w-full max-w-sm flex-col rounded-t-2xl bg-paper outline-none sm:rounded-2xl"
      >
        <div className="flex items-center justify-between px-4 pt-3">
          <p role="status" className="text-sm font-medium text-payment">
            {t.saved}
          </p>
          <button
            type="button"
            onClick={onClose}
            aria-label={r.close}
            className="-me-2 grid size-11 place-items-center rounded-full text-ink-muted active:bg-bone-strong"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>

        <div className="overflow-y-auto px-4 pb-2">
          {/* Ticket térmico: papel blanco, monoespaciado, separadores punteados */}
          <article
            aria-label={r.title}
            className="mx-auto w-full max-w-[280px] bg-white px-4 py-5 font-mono text-[13px] leading-snug text-black shadow-md"
          >
            <header className="text-center">
              <p className="text-base font-bold uppercase">{data.shopName}</p>
              <p className="mt-0.5 text-xs">{r.title}</p>
            </header>
            <hr className="my-3 border-t border-dashed border-black/60" />
            <dl className="space-y-1.5">
              {rows.map((row) => (
                <div key={row.key} className="flex items-baseline justify-between gap-3">
                  <dt className="shrink-0">{row.label}</dt>
                  <dd className={`min-w-0 break-words text-end ${row.strong ? "font-bold" : ""}`}>
                    {row.ltr ? (
                      <span dir="ltr" className="inline-block tabular-nums [unicode-bidi:isolate]">
                        {row.value}
                      </span>
                    ) : (
                      row.value
                    )}
                  </dd>
                </div>
              ))}
            </dl>
            <hr className="my-3 border-t border-dashed border-black/60" />
            <p className="text-center text-xs">{r.thanks}</p>
          </article>
        </div>

        <div
          className="grid grid-cols-2 gap-2 px-4 pt-2"
          style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}
        >
          <button
            type="button"
            onClick={onCopy}
            className="min-h-[52px] rounded-card border border-line bg-bone text-sm font-semibold active:bg-bone-strong"
          >
            {copy === "ok" ? r.copied : copy === "fail" ? r.copyFailed : r.copy}
          </button>
          <a
            href={waUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="flex min-h-[52px] items-center justify-center rounded-card bg-payment text-sm font-semibold text-white active:opacity-90"
          >
            {r.openWhatsApp}
          </a>
        </div>
      </div>
    </div>
  );
}
