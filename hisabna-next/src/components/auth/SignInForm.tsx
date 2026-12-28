"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState, type FormEvent } from "react";
import { BrandMark } from "@/components/BrandMark";
import type { Locale } from "@/i18n/config";
import type { Dictionary } from "@/i18n/dictionaries";
import { getDb } from "@/lib/offline/db";
import { getSupabase } from "@/lib/supabase/client";
import { countUnsent, signOutAndWipe } from "@/lib/supabase/signOut";

const field = "min-h-11 w-full rounded-lg border border-line bg-paper px-3 text-base";

export function SignInForm({ locale, t }: { locale: Locale; t: Dictionary["auth"] }) {
  const router = useRouter();
  const [configured, setConfigured] = useState<boolean | null>(null);
  const [email, setEmail] = useState<string | null>(null); // sesión actual
  const [form, setForm] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const sb = getSupabase();
    setConfigured(sb !== null);
    void sb?.auth.getSession().then(({ data }) => setEmail(data.session?.user.email ?? null)).catch(() => {});
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const sb = getSupabase();
    if (!sb || busy) return;
    setBusy(true);
    setError(null);
    try {
      const { error: err } = await sb.auth.signInWithPassword({ email: form.email.trim(), password: form.password });
      if (err) setError(err.status && err.status < 500 ? t.invalid : t.generic);
      else router.push(`/${locale}/accounts`);
    } catch {
      setError(t.generic);
    } finally {
      setBusy(false);
    }
  }

  const [unsent, setUnsent] = useState<number | null>(null);
  async function signOut(confirmed = false) {
    const sb = getSupabase();
    if (!sb || busy) return;
    setBusy(true);
    setError(null);
    try {
      const n = await countUnsent(getDb());
      if (n > 0 && !confirmed) {
        setUnsent(n); // hay cambios sin subir: se pide confirmar que se descartan
        return;
      }
      await signOutAndWipe(sb, getDb(), localStorage);
      setUnsent(null);
      setEmail(null);
      router.replace(`/${locale}/login`);
      router.refresh();
    } catch {
      setError(t.signOutFailed);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-sm space-y-4">
      <BrandMark size={56} />
      <h1 className="text-lg font-semibold">{t.title}</h1>
      {configured === false ? <p className="text-sm text-ink-muted">{t.unconfigured}</p> : null}
      {email ? (
        <div className="space-y-3">
          <p className="text-sm">
            {t.signedInAs} <bdi dir="ltr">{email}</bdi>
          </p>
          {unsent !== null && <p role="alert" className="text-sm text-ink-muted">{t.signOutPending.replace("{count}", String(unsent))}</p>}
          <button type="button" disabled={busy} onClick={() => void signOut(unsent !== null)} className="min-h-11 rounded-lg border border-line px-4 text-sm font-medium disabled:opacity-50">
            {unsent !== null ? t.signOutDiscard : t.signOut}
          </button>
          {error && <p role="alert" className="text-sm text-ink-muted">{error}</p>}
        </div>
      ) : configured ? (
        <form onSubmit={submit} className="space-y-3">
          <label className="block space-y-1 text-sm">
            <span>{t.email}</span>
            <input
              type="email"
              dir="ltr"
              autoComplete="email"
              required
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              className={field}
            />
          </label>
          <label className="block space-y-1 text-sm">
            <span>{t.password}</span>
            <input
              type="password"
              dir="ltr"
              autoComplete="current-password"
              required
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
              className={field}
            />
          </label>
          {error ? (
            <p role="alert" className="text-sm text-debt">
              {error}
            </p>
          ) : null}
          <button type="submit" disabled={busy} className="min-h-11 w-full rounded-lg bg-primary px-4 text-sm font-medium text-primary-ink disabled:opacity-50">
            {busy ? t.submitting : t.signIn}
          </button>
        </form>
      ) : null}
      <p className="text-xs text-ink-muted">{t.localNote}</p>
    </section>
  );
}
