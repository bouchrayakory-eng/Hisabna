import { describe, expect, it } from 'vitest';
import { balanceOf, closeOrder, totalOwed } from './ledger';
import { formatMRU, normalizePhone, parseAmount } from './money';
import { waLink } from './whatsapp';
import type { OrderLine } from './types';

let n = 0;
const id = () => `id${++n}`;
const lines: OrderLine[] = [{ productId: 'p', name: 'Té', price: 100, qty: 3 }];

describe('closeOrder', () => {
  it('fiado: saldo = total', () => {
    const r = closeOrder({ customerId: 'c', lines, settlement: 'credit' }, 0, id);
    if (!r.ok) throw new Error('x');
    expect(balanceOf(r.entries, 'c')).toBe(300);
  });
  it('parcial: saldo = resto', () => {
    const r = closeOrder({ customerId: 'c', lines, settlement: 'partial', partialPaid: 100, method: 'bankily' }, 0, id);
    if (!r.ok) throw new Error('x');
    expect(balanceOf(r.entries, 'c')).toBe(200);
  });
  it('pagado: saldo 0', () => {
    const r = closeOrder({ customerId: 'c', lines, settlement: 'paid', method: 'cash' }, 0, id);
    if (!r.ok) throw new Error('x');
    expect(balanceOf(r.entries, 'c')).toBe(0);
  });
  it('rechaza fiado sin cliente y parcial inválido', () => {
    expect(closeOrder({ customerId: null, lines, settlement: 'credit' }, 0, id)).toEqual({ ok: false, error: 'customer_required' });
    expect(closeOrder({ customerId: 'c', lines, settlement: 'partial', partialPaid: 300, method: 'cash' }, 0, id)).toEqual({ ok: false, error: 'invalid_partial' });
  });
});

describe('totalOwed', () => {
  it('ignora saldos a favor', () => {
    const e = (customerId: string, kind: 'debt' | 'payment', amount: number) =>
      ({ id: id(), customerId, kind, amount, note: '', createdAt: 0 } as const);
    expect(totalOwed([e('a', 'debt', 50), e('b', 'payment', 20)])).toBe(50);
  });
});

describe('money/phone/wa', () => {
  it('parsea dígitos árabes', () => expect(parseAmount('١٬٢٠٠')).toBe(1200));
  it('rechaza 0 y vacío', () => { expect(parseAmount('0')).toBeNull(); expect(parseAmount('')).toBeNull(); });
  it('formatea con dígitos latinos', () => expect(formatMRU(12500)).toBe('12,500'));
  it('normaliza teléfonos', () => {
    expect(normalizePhone('22 44 00 00')).toBe('22222440000');
    expect(normalizePhone('+222 22 44 00 00')).toBe('22222440000');
    expect(normalizePhone('12')).toBeNull();
  });
  it('construye wa.me', () => expect(waLink('22222440000', 'a b')).toBe('https://wa.me/22222440000?text=a%20b'));
});
