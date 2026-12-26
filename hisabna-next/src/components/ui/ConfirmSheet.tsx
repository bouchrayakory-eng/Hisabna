"use client";

import { useCallback, useId, useRef, useState, type ReactNode } from "react";
import { Sheet } from "./Sheet";

export type ConfirmOptions = {
  title: string;
  body: ReactNode;
  confirmLabel: string;
  cancelLabel: string;
  /** "danger" para borrados/archivados; "primary" para cambios sensibles no destructivos. */
  tone?: "danger" | "primary";
  /**
   * Borrados de alto impacto: el botón de confirmar queda deshabilitado hasta marcar esta casilla
   * (un paso explícito más, en lugar de un único toque).
   */
  ackLabel?: string;
};

type Props = ConfirmOptions & { onConfirm: () => void; onCancel: () => void };

/** Confirmación genérica para acciones críticas. Cancelar es la acción con foco por defecto. */
export function ConfirmSheet({ title, body, confirmLabel, cancelLabel, tone = "danger", ackLabel, onConfirm, onCancel }: Props) {
  const [acked, setAcked] = useState(false);
  const ackId = useId();
  const canConfirm = ackLabel === undefined || acked;
  const confirmCls =
    tone === "danger"
      ? "border border-debt bg-paper text-debt active:bg-debt-soft"
      : "bg-primary text-primary-ink active:opacity-90";

  return (
    <Sheet title={title} closeLabel={cancelLabel} onClose={onCancel}>
      <div className="text-sm text-ink-muted">{body}</div>
      {ackLabel !== undefined && (
        <label htmlFor={ackId} className="mt-4 flex min-h-11 items-start gap-3 text-sm font-medium text-ink">
          <input id={ackId} type="checkbox" checked={acked} onChange={(e) => setAcked(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-[var(--color-debt)]" />
          <span>{ackLabel}</span>
        </label>
      )}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          type="button"
          autoFocus
          onClick={onCancel}
          className="min-h-[52px] rounded-card border border-line text-sm font-semibold active:bg-bone-strong"
        >
          {cancelLabel}
        </button>
        <button
          type="button"
          disabled={!canConfirm}
          onClick={onConfirm}
          className={`min-h-[52px] rounded-card text-sm font-semibold disabled:opacity-40 ${confirmCls}`}
        >
          {confirmLabel}
        </button>
      </div>
    </Sheet>
  );
}

/**
 * Hook de confirmación: `if (!(await ask({...}))) return;` y `{dialog}` en el JSX.
 * Una sola confirmación abierta a la vez; si se abre otra, la anterior se resuelve a false.
 */
export function useConfirm(): { ask: (options: ConfirmOptions) => Promise<boolean>; dialog: ReactNode } {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const settle = useCallback((ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOptions(null);
  }, []);

  const ask = useCallback((o: ConfirmOptions) => {
    resolver.current?.(false);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
      setOptions(o);
    });
  }, []);

  const dialog = options ? <ConfirmSheet {...options} onConfirm={() => settle(true)} onCancel={() => settle(false)} /> : null;
  return { ask, dialog };
}
