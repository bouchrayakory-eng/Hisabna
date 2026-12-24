import { LANGS } from '../i18n';
import { useStore } from '../store';

export function Settings() {
  const { t, settings, setSettings } = useStore();
  return (
    <section className="card">
      <label>{t.shopName}
        <input value={settings.shop} dir="auto" onChange={(e) => setSettings({ ...settings, shop: e.target.value })} />
      </label>
      <div className="row" role="group" aria-label="Language">
        {LANGS.map((l) => (
          <button key={l.code} type="button" className={`btn${settings.lang === l.code ? ' primary' : ''}`} aria-pressed={settings.lang === l.code}
            onClick={() => setSettings({ ...settings, lang: l.code })}>{l.label}</button>
        ))}
      </div>
      <p className="muted">{t.offlineNote}</p>
    </section>
  );
}
