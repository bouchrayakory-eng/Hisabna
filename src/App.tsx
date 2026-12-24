import { useState } from 'react';
import { useStore } from './store';
import { Catalog } from './ui/Catalog';
import { CustomerDetail } from './ui/CustomerDetail';
import { Customers } from './ui/Customers';
import { OrderScreen } from './ui/Order';
import { Settings } from './ui/Settings';

type Tab = 'customers' | 'order' | 'catalog' | 'settings';
const TABS: readonly Tab[] = ['customers', 'order', 'catalog', 'settings'];

export function App() {
  const { ready, t } = useStore();
  const [tab, setTab] = useState<Tab>('customers');
  const [customerId, setCustomerId] = useState<string | null>(null);
  if (!ready) return null;

  return (
    <div className="app">
      <main>
        {tab === 'customers' && (customerId
          ? <CustomerDetail id={customerId} onBack={() => setCustomerId(null)} />
          : <Customers onOpen={setCustomerId} />)}
        {tab === 'order' && <OrderScreen />}
        {tab === 'catalog' && <Catalog />}
        {tab === 'settings' && <Settings />}
      </main>
      <nav aria-label="Principal">
        {TABS.map((k) => (
          <button key={k} type="button" aria-current={tab === k ? 'page' : undefined}
            onClick={() => { setTab(k); setCustomerId(null); }}>{t.tabs[k]}</button>
        ))}
      </nav>
    </div>
  );
}
