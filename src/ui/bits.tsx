import { useState, type ReactNode } from 'react';
import { formatMRU } from '../domain/money';
import { waLink } from '../domain/whatsapp';
import { useStore } from '../store';

/** Aísla cifras/teléfonos del flujo bidi. */
export const Ltr = ({ children }: { children: ReactNode }) => (
  <span dir="ltr" className="ltr">{children}</span>
);

export const Money = ({ value }: { value: number }) => (
  <Ltr>{formatMRU(value)} <small>MRU</small></Ltr>
);

export const ErrorLine = ({ msg }: { msg: string | null }) =>
  msg ? <p className="err" role="alert">{msg}</p> : null;

interface PreviewProps { phone: string; initialText: string; onClose: () => void }

/** Vista previa editable antes de abrir wa.me. */
export function WaPreview({ phone, initialText, onClose }: PreviewProps) {
  const { t } = useStore();
  const [text, setText] = useState(initialText);
  return (
    <div className="overlay" role="dialog" aria-modal="true" aria-label={t.preview}>
      <div className="sheet">
        <h2>{t.preview}</h2>
        <p className="muted">{t.to}: <Ltr>+{phone}</Ltr></p>
        <textarea value={text} onChange={(e) => setText(e.target.value)} rows={9} dir="auto" />
        <p className="muted">{t.previewHint}</p>
        <div className="row">
          <a className="btn primary" href={waLink(phone, text)} target="_blank" rel="noopener noreferrer" onClick={onClose}>
            {t.openWhatsApp}
          </a>
          <button className="btn" type="button" onClick={onClose}>{t.close}</button>
        </div>
      </div>
    </div>
  );
}
