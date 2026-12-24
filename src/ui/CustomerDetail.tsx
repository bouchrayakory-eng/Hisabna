import { useState, type FormEvent } from 'react';
import { balanceOf } from '../domain/ledger';
import { parseAmount } from '../domain/money';
import { PAY_METHODS, type EntryKind, type LedgerEntry, type PayMethod } from '../domain/types';
import { DICTS } from '../i18n';
import { useStore } from '../store';
import { ErrorLine, Ltr, Money, WaPreview } from './bits';

export function CustomerDetail({ id, onBack }: { id: string; onBack: () => void }) {
  const { t, customers, entries, addEntry, settings } = useStore();
  const customer = customers.find((c) => c.id === id);
  const [form, setForm] = useState<EntryKind | null>(null);
  const [amount, setAmount] = useState('');
  const [note, setNote] = useState('');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [err, setErr] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ text: string } | null>(null);

  if (!customer) return null;
  const mine = entries.filter((e) => e.customerId === id).sort((a, b) => b.createdAt - a.createdAt);
  const bal = balanceOf(entries, id);
  const ct = DICTS[customer.lang]; // los mensajes salen en el idioma del cliente

  const base = { shop: settings.shop || 'Hisabna', name: customer.name };

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (form === null) return;
    const n = parseAmount(amount);
    if (n === null) return setErr(t.errors.invalidAmount);
    const entry: LedgerEntry = {
      id: crypto.randomUUID(), customerId: id, kind: form, amount: n, note: note.trim(), createdAt: Date.now(),
      ...(form === 'payment' ? { method } : {}),
    };
    try { await addEntry(entry); } catch { return setErr(t.errors.storage); }
    if (form === 'payment') {
      setPreview({ text: ct.msg.receipt({ ...base, amount: n, balance: bal - n, method: ct.methods[method] }) });
    }
    setForm(null); setAmount(''); setNote(''); setErr(null);
  }

  return (
    <section>
      <button className="btn" type="button" onClick={onBack}>← {t.back}</button>
      <h1 dir="auto">{customer.name}</h1>
      <p className="muted"><Ltr>+{customer.phone}</Ltr></p>
      <div className="total">
        <span>{t.balance}</span>
        <strong className={bal > 0 ? 'debt' : 'ok'}><Money value={bal} /></strong>
      </div>
      <div className="row">
        <button className="btn" type="button" onClick={() => setForm('debt')}>{t.addDebt}</button>
        <button className="btn primary" type="button" onClick={() => setForm('payment')}>{t.addPayment}</button>
        {bal > 0 && (
          <button className="btn" type="button" onClick={() => setPreview({ text: ct.msg.reminder({ ...base, amount: 0, balance: bal }) })}>
            {t.sendReminder}
          </button>
        )}
      </div>
      {form !== null && (
        <form className="card" onSubmit={(e) => void submit(e)}>
          <h2>{form === 'debt' ? t.addDebt : t.addPayment}</h2>
          <label>{t.amount}<input value={amount} onChange={(e) => setAmount(e.target.value)} inputMode="numeric" dir="ltr" autoFocus /></label>
          {form === 'payment' && (
            <label>{t.method}
              <select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
                {PAY_METHODS.map((k) => <option key={k} value={k}>{t.methods[k]}</option>)}
              </select>
            </label>
          )}
          <label>{t.note}<input value={note} onChange={(e) => setNote(e.target.value)} dir="auto" /></label>
          <ErrorLine msg={err} />
          <div className="row">
            <button className="btn primary" type="submit">{t.save}</button>
            <button className="btn" type="button" onClick={() => { setForm(null); setErr(null); }}>{t.cancel}</button>
          </div>
        </form>
      )}
      <h2>{t.history}</h2>
      {mine.length === 0 && <p className="muted">{t.empty}</p>}
      <ul className="ledger">
        {mine.map((e) => (
          <li key={e.id} className="line static">
            <span className="who">
              <b>{e.kind === 'debt' ? t.debtLabel : t.paymentLabel}{e.method ? ` · ${t.methods[e.method]}` : ''}</b>
              <small><Ltr>{new Date(e.createdAt).toLocaleDateString('en-GB')}</Ltr>{e.note ? ' · ' : ''}<span dir="auto">{e.note}</span></small>
            </span>
            <span className={e.kind === 'debt' ? 'debt' : 'ok'}><Ltr>{e.kind === 'debt' ? '+' : '−'}<Money value={e.amount} /></Ltr></span>
          </li>
        ))}
      </ul>
      {preview && <WaPreview phone={customer.phone} initialText={preview.text} onClose={() => setPreview(null)} />}
    </section>
  );
}
