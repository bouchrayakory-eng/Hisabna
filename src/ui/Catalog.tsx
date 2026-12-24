import { useState, type FormEvent } from 'react';
import { parseAmount } from '../domain/money';
import { useStore } from '../store';
import { ErrorLine, Money } from './bits';

export function Catalog() {
  const { t, products, saveProduct } = useStore();
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const active = products.filter((p) => p.active);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const n = parseAmount(price);
    if (name.trim() === '') return setErr(t.errors.nameRequired);
    if (n === null) return setErr(t.errors.invalidAmount);
    try { await saveProduct({ id: crypto.randomUUID(), name: name.trim(), price: n, active: true }); }
    catch { return setErr(t.errors.storage); }
    setName(''); setPrice(''); setErr(null);
  }

  return (
    <section>
      <form className="card" onSubmit={(e) => void submit(e)}>
        <label>{t.name}<input value={name} onChange={(e) => setName(e.target.value)} dir="auto" /></label>
        <label>{t.price} (MRU)<input value={price} onChange={(e) => setPrice(e.target.value)} inputMode="numeric" dir="ltr" /></label>
        <ErrorLine msg={err} />
        <button className="btn primary" type="submit">{t.addProduct}</button>
      </form>
      {active.length === 0 && <p className="muted">{t.noProducts}</p>}
      <ul className="ledger">
        {active.map((p) => (
          <li key={p.id} className="line static">
            <b dir="auto">{p.name}</b>
            <span className="row">
              <Money value={p.price} />
              <button className="btn" type="button" onClick={() => void saveProduct({ ...p, active: false })}>{t.remove}</button>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
