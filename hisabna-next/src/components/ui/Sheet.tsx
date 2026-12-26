"use client";

import { useEffect, useRef, type ReactNode } from "react";

type Props = {
  title: string;
  closeLabel: string;
  onClose: () => void;
  /** Mientras es true no se puede cerrar (guardado en curso). */
  busy?: boolean;
  children: ReactNode;
};

/** Bottom sheet genérico: foco, Escape, bloqueo de scroll y safe-area. */
export function Sheet({ title, closeLabel, onClose, busy = false, children }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const busyRef = useRef(busy);
  busyRef.current = busy;

  useEffect(() => {
    ref.current?.focus();
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !busyRef.current) onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = prev;
      window.removeEventListener("keydown", onKey);
    };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-30 flex items-end justify-center">
      <div className="absolute inset-0 bg-black/50" onClick={() => !busy && onClose()} aria-hidden />
      <div
        ref={ref}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className="relative flex max-h-[94dvh] w-full max-w-xl flex-col rounded-t-2xl border-t border-line bg-paper shadow-2xl outline-none"
      >
        <div className="flex items-center justify-between px-4 pb-1 pt-3">
          <h2 className="text-base font-semibold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            aria-label={closeLabel}
            className="-me-2 grid size-11 place-items-center rounded-full text-ink-muted active:bg-bone-strong"
          >
            <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" aria-hidden>
              <path d="M6 6l12 12M18 6L6 18" />
            </svg>
          </button>
        </div>
        <div className="overflow-y-auto px-4" style={{ paddingBottom: "calc(1rem + env(safe-area-inset-bottom))" }}>
          {children}
        </div>
      </div>
    </div>
  );
}
