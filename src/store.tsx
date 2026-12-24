import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { getAll, putAll, type Write } from './db/db';
import { closeOrder, type CloseInput, type CloseResult } from './domain/ledger';
import type { Customer, LedgerEntry, Order, Product } from './domain/types';
import { DICTS, dirOf, type Dict } from './i18n';
import type { Lang } from './domain/types';

interface Settings { lang: Lang; shop: string }
const SETTINGS_KEY = 'hisabna.settings';

function loadSettings(): Settings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (raw) {
      const p = JSON.parse(raw) as Partial<Settings>;
      if (p.lang === 'ar' || p.lang === 'fr' || p.lang === 'es') return { lang: p.lang, shop: p.shop ?? '' };
    }
  } catch { /* usa valores por defecto */ }
  return { lang: 'fr', shop: '' };
}

interface Store {
  ready: boolean;
  customers: Customer[];
  products: Product[];
  entries: LedgerEntry[];
  orders: Order[];
  settings: Settings;
  t: Dict;
  setSettings: (s: Settings) => void;
  saveCustomer: (c: Customer) => Promise<void>;
  saveProduct: (p: Product) => Promise<void>;
  addEntry: (e: LedgerEntry) => Promise<void>;
  closeOrder: (input: CloseInput) => Promise<CloseResult>;
}

const Ctx = createContext<Store | null>(null);
export const useStore = (): Store => {
  const s = useContext(Ctx);
  if (!s) throw new Error('StoreProvider ausente');
  return s;
};

const upsert = <T extends { id: string }>(list: T[], v: T): T[] =>
  list.some((x) => x.id === v.id) ? list.map((x) => (x.id === v.id ? v : x)) : [...list, v];

export function StoreProvider({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [entries, setEntries] = useState<LedgerEntry[]>([]);
  const [orders, setOrders] = useState<Order[]>([]);
  const [settings, setSettingsState] = useState<Settings>(loadSettings);

  useEffect(() => {
    void Promise.all([
      getAll<Customer>('customers'), getAll<Product>('products'),
      getAll<LedgerEntry>('entries'), getAll<Order>('orders'),
    ]).then(([c, p, e, o]) => {
      setCustomers(c); setProducts(p); setEntries(e); setOrders(o); setReady(true);
    });
  }, []);

  useEffect(() => {
    document.documentElement.lang = settings.lang;
    document.documentElement.dir = dirOf(settings.lang);
  }, [settings.lang]);

  const setSettings = useCallback((s: Settings) => {
    setSettingsState(s);
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(s));
  }, []);

  const saveCustomer = useCallback(async (c: Customer) => {
    await putAll([{ store: 'customers', value: c }]);
    setCustomers((l) => upsert(l, c));
  }, []);
  const saveProduct = useCallback(async (p: Product) => {
    await putAll([{ store: 'products', value: p }]);
    setProducts((l) => upsert(l, p));
  }, []);
  const addEntry = useCallback(async (e: LedgerEntry) => {
    await putAll([{ store: 'entries', value: e }]);
    setEntries((l) => [...l, e]);
  }, []);
  const closeOrderAction = useCallback(async (input: CloseInput): Promise<CloseResult> => {
    const r = closeOrder(input, Date.now(), () => crypto.randomUUID());
    if (!r.ok) return r;
    const writes: Write[] = [
      { store: 'orders', value: r.order },
      ...r.entries.map((value): Write => ({ store: 'entries', value })),
    ];
    await putAll(writes);
    setOrders((l) => [...l, r.order]);
    setEntries((l) => [...l, ...r.entries]);
    return r;
  }, []);

  const value = useMemo<Store>(() => ({
    ready, customers, products, entries, orders, settings, t: DICTS[settings.lang],
    setSettings, saveCustomer, saveProduct, addEntry, closeOrder: closeOrderAction,
  }), [ready, customers, products, entries, orders, settings, setSettings, saveCustomer, saveProduct, addEntry, closeOrderAction]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
