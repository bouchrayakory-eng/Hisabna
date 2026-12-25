import type { ReactNode } from "react";

export type BadgeTone = "pending" | "ok" | "rejected" | "partial";

const toneClass: Record<BadgeTone, string> = {
  pending: "bg-status-pending-soft text-status-pending",
  ok: "bg-status-verified-soft text-status-verified",
  rejected: "bg-status-rejected-soft text-status-rejected",
  partial: "bg-amber/20 text-ink",
};

// Un glifo por estado: el significado no depende solo del color.
const iconPath: Record<BadgeTone, string> = {
  pending: "M12 7v5l3 2M12 4a8 8 0 1 0 0 16 8 8 0 0 0 0-16Z",
  ok: "m6 12 4 4 8-8",
  rejected: "m7 7 10 10M17 7 7 17",
  partial: "M12 4a8 8 0 1 0 0 16V4Z",
};

/** Insignia de estado única para pedidos y pagos: glifo + texto + color. */
export function StatusBadge({ tone, children }: { tone: BadgeTone; children: ReactNode }) {
  return (
    <span className={`inline-flex items-center gap-1 whitespace-nowrap rounded-full px-2 text-[11px] font-semibold leading-5 ${toneClass[tone]}`}>
      <svg viewBox="0 0 24 24" className="size-3 shrink-0" fill="none" stroke="currentColor" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        <path d={iconPath[tone]} />
      </svg>
      {children}
    </span>
  );
}
