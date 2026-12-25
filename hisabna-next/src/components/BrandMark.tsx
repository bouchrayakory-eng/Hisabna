/**
 * Isotipo de Hisabna (recibo + verificación) para tamaños pequeños: cabecera, login.
 * Solo el símbolo: el lockup "HISABNA / حسابنا" no se lee a 32 px. Decorativo: el nombre va como texto al lado.
 */
export function BrandMark({ size = 28, className = "" }: { size?: number; className?: string }) {
  return (
    <svg viewBox="0 0 512 512" width={size} height={size} className={`shrink-0 ${className}`} aria-hidden focusable="false">
      <rect width="512" height="512" rx="112" fill="var(--primary)" />
      <g fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path d="M164 120H348V396L322 372L296 396L270 372L244 396L218 372L192 396L164 372Z" stroke="var(--paper)" strokeWidth="26" />
        <path d="M204 168H308M204 208H268" stroke="var(--paper)" strokeWidth="22" />
        <path d="M206 284L244 322L312 246" stroke="var(--accent)" strokeWidth="32" />
      </g>
    </svg>
  );
}
