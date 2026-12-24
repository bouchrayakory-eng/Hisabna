export type Lang = 'ar' | 'fr' | 'es';
export type PayMethod = 'bankily' | 'masrvi' | 'sedad' | 'cash';
export const PAY_METHODS: readonly PayMethod[] = ['bankily', 'masrvi', 'sedad', 'cash'];

/** Todos los importes son enteros en MRU (sin decimales). */
export interface Customer {
  id: string;
  name: string;
  /** Normalizado, solo dígitos con prefijo país (p.ej. 22244000000). */
  phone: string;
  lang: Lang;
  createdAt: number;
}

export interface Product {
  id: string;
  name: string;
  price: number;
  active: boolean;
}

export type EntryKind = 'debt' | 'payment';

/** Libro mayor append-only. El saldo = Σ debt − Σ payment. */
export interface LedgerEntry {
  id: string;
  customerId: string;
  kind: EntryKind;
  amount: number;
  method?: PayMethod;
  orderId?: string;
  note: string;
  createdAt: number;
}

export interface OrderLine {
  productId: string;
  name: string;
  price: number;
  qty: number;
}

export type Settlement = 'paid' | 'partial' | 'credit';

export interface Order {
  id: string;
  customerId: string | null;
  lines: OrderLine[];
  total: number;
  paid: number;
  method?: PayMethod;
  settlement: Settlement;
  createdAt: number;
}
