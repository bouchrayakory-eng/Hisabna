import { useState } from 'react';
import { orderTotal } from '../domain/ledger';
import { parseAmount } from '../domain/money';
import { PAY_METHODS, type Order, type OrderLine, type PayMethod, type Settlement } from '../domain/types';
import { DICTS, type OrderMsgCtx } from '../i18n';
import { formatMRU } from '../domain/money';
import { useStore } from '../store';
import { ErrorLine, Money, WaPreview } from './bits';

const SETTLEMENTS: readonly Settlement[] = ['paid', 'partial', 'credit'];

export function OrderScreen() {
  const { t, products, customers, closeOrder, settings } = useStore();
  const [qty, setQty] = useState<Record<string, number>>({});
  const [customerId, setCustomerId] = useState('');
  const [settlement, setSettlement] = useState<Settlement>('paid');
  const [method, setMethod] = useState<PayMethod>('cash');
  const [partial, setPartial] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState<Order | null>(null);
  const [preview, setPreview] = useState(false);

  const active = products.filter((p) => p.active);
  const lines: OrderLine[] = active
    .filter((p) => (qty[p.id] ?? 0) > 0)
    .map((p) => ({ productId: p.id, name: p.name, price: p.price, qty: qty[p.id] ?? 0 }));
  const total = orderTotal(lines);
  const bump = (id: string, d: number) => setQty((q) => ({ ...q, [id]: Math.max(0, (q[id] ?? 0) + d) }));

  async function close() {
    const partialPaid = parseAmount(partial);
    const r = await closeOrder({
      customerId: customerId === '' ? null : customerId,
      lines, settlement,
      ...(settlement === 'partial' ? { partialPaid: partialPaid ?? 0 } : {}),
      ...(settlement !== 'credit' ? { method } : {}),
    }).catch(() => null);
    if (r === null) return setErr(t.errors.storage);
    if (!r.ok) return setErr(t.errors[r.error]);
    setErr(null); setDone(r.order);
  }

  if (done) {
    const c = customers.find((x) => x.id === done.customerId);
    const ct = DICTS[c?.lang ?? settings.lang];
    const ctx: OrderMsgCtx = {
      shop: settings.shop || 'Hisabna', name: c?.name ?? '',
      lines: done.lines.map((l) => `${l.qty} × ${l.name} — ${formatMRU(l.price * l.qty)}`),
      total: done.total, paid: done.paid, balance: done.total - done.paid,
    };
    return (
      <section>
        <h1>{t.orderClosed}</h1>
        <p><Money value={done.total} /> · {t.settlement[done.settlement]}</p>
        <div className="row">
          {c && <button className="btn primary" type="button" onClick={() => setPreview(true)}>{t.sendOrder}</button>}
          <button className="btn" type="button" onClick={() => { setDone(null); setQty({}); setPartial(''); }}>{t.newOrder}</button>
        </div>
        {preview && c && <WaPreview phone={c.phone} initialText={ct.msg.order(ctx)} onClose={() => setPreview(false)} />}
      </section>
    );
  }

  return (
    <section>
      {active.length === 0 && <p className="muted">{t.noProducts}</p>}
      <ul className="ledger">
        {active.map((p) => (
          <li key={p.id} className="line static">
            <span className="who"><b dir="auto">{p.name}</b><small><Money value={p.price} /></small></span>
            <span className="row">
              <button className="btn" type="button" aria-label="−" onClick={() => bump(p.id, -1)}>−</button>
              <output className="qty">{qty[p.id] ?? 0}</output>
              <button className="btn" type="button" aria-label="+" onClick={() => bump(p.id, 1)}>+</button>
            </span>
          </li>
        ))}
      </ul>
      <div className="total"><span>{t.total}</span><strong><Money value={total} /></strong></div>
      <div className="card">
        <label>{t.customer}
          <select value={customerId} onChange={(e) => setCustomerId(e.target.value)}>
            <option value="">{t.walkIn}</option>
            {customers.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
        <fieldset>
          {SETTLEMENTS.map((s) => (
            <label key={s} className="radio">
              <input type="radio" name="settlement" checked={settlement === s} onChange={() => setSettlement(s)} /> {t.settlement[s]}
            </label>
          ))}
        </fieldset>
        {settlement === 'partial' && (
          <label>{t.paidNow}<input value={partial} onChange={(e) => setPartial(e.target.value)} inputMode="numeric" dir="ltr" /></label>
        )}
        {settlement !== 'credit' && (
          <label>{t.method}
            <select value={method} onChange={(e) => setMethod(e.target.value as PayMethod)}>
              {PAY_METHODS.map((k) => <option key={k} value={k}>{t.methods[k]}</option>)}
            </select>
          </label>
        )}
        <ErrorLine msg={err} />
        <button className="btn primary" type="button" onClick={() => void close()}>{t.closeOrder}</button>
      </div>
    </section>
  );
}
