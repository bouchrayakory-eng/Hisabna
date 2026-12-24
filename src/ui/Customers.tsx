import { useMemo, useState, type FormEvent } from 'react';
import { balanceOf, totalOwed } from '../domain/ledger';
import { normalizePhone } from '../domain/money';
import type { Lang } from '../domain/types';
import { LANGS } from '../i18n';
import { useStore } from '../store';
import { ErrorLine, Ltr, Money } from './bits';

export function Customers({ onOpen }: { onOpen: (id: string) => void }) {
  const { t, customers, entries, saveCustomer, settings } = useStore();
  const [q, setQ] = useState('');
  const [adding, setAdding] = useState(false);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [lang, setLang] = useState<Lang>(settings.lang);
  const [err, setErr] = useState<string | null>(null);

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return customers
      .filter((c) => c.name.toLowerCase().includes(needle) || c.phone.includes(needle))
      .map((c) => ({ c, bal: balanceOf(entries, c.id) }))
      .sort((a, b) => b.bal - a.bal);
  }, [customers, entries, q]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const p = normalizePhone(phone);
    if (name.trim() === '') return setErr(t.errors.nameRequired);
    if (p === null) return setErr(t.errors.invalidPhone);
    try {
      await saveCustomer({ id: crypto.randomUUID(), name: name.trim(), phone: p, lang, createdAt: Date.now() });
    } catch { return setErr(t.errors.storage); }
    setName(''); setPhone(''); setErr(null); setAdding(false);
  }

  return (
    <section>
      <div className="total">
        <span>{t.owedTotal}</span>
        <strong><Money value={totalOwed(entries)} /></strong>
      </div>
      <div className="row">
        <input type="search" placeholder={t.search} value={q} onChange={(e) => setQ(e.target.value)} />
        <button className="btn primary" type="button" onClick={() => setAdding((v) => !v)}>+ {t.addCustomer}</button>
      </div>
      {adding && (
        <form className="card" onSubmit={(e) => void submit(e)}>
          <label>{t.name}<input value={name} onChange={(e) => setName(e.target.value)} dir="auto" /></label>
          <label>{t.phone}<input value={phone} onChange={(e) => setPhone(e.target.value)} inputMode="tel" dir="ltr" placeholder="22 44 00 00" /></label>
          <label>{t.language}
            <select value={lang} onChange={(e) => setLang(e.target.value as Lang)}>
              {LANGS.map((l) => <option key={l.code} value={l.code}>{l.label}</option>)}
            </select>
          </label>
          <ErrorLine msg={err} />
          <button className="btn primary" type="submit">{t.save}</button>
        </form>
      )}
      {rows.length === 0 && <p className="muted">{t.noCustomers}</p>}
      <ul className="ledger">
        {rows.map(({ c, bal }) => (
          <li key={c.id}>
            <button type="button" className="line" onClick={() => onOpen(c.id)}>
              <span className="who"><b dir="auto">{c.name}</b><small><Ltr>+{c.phone}</Ltr></small></span>
              <span className={bal > 0 ? 'debt' : 'ok'}>
                {bal === 0 ? t.settled : <><small>{bal > 0 ? t.owes : t.inFavor}</small> <Money value={Math.abs(bal)} /></>}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
