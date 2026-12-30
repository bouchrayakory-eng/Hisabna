"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, type ReactNode } from "react";
import { formatPlural, type Dictionary } from "@/i18n/dictionaries";
import type { Locale } from "@/i18n/config";
import { BrandMark } from "./BrandMark";
import { InstallButton } from "./InstallButton";
import { LanguageSwitcher } from "./LanguageSwitcher";
import { SignOutButton } from "./SignOutButton";
import { StoreNotice } from "./StoreNotice";
import { SyncIndicator } from "./SyncIndicator";
import { getDb, watch } from "@/lib/offline/db";
import { usePullError } from "@/lib/offline/settings";
import { SYNC_OWNER_KEY } from "@/lib/supabase/activeStore";
import { useSync } from "./sync-context";

const icons = {
  accounts: "M4 6h16M4 12h16M4 18h10",
  orders: "M6 4h12v16l-3-2-3 2-3-2-3 2V4Zm3 4h6M9 12h6",
  catalog: "M4 4h7v7H4V4Zm9 0h7v7h-7V4ZM4 13h7v7H4v-7Zm9 0h7v7h-7v-7Z",
} as const;

const destinations = ["accounts", "orders", "catalog"] as const;

function SyncStatus({ locale, dict }: { locale: Locale; dict: Dictionary }) {
  const { auth, online, pending, conflicts, syncing, canSync, syncNow, storeIssue, expectSync } = useSync();
  const s = dict.status;
  const pullError = usePullError();
  const pendingText = pending > 0 ? formatPlural(locale, s.pending, pending) : null;

  let text: string;
  let dot: string;
  if (!online) {
    text = pendingText ? `${s.offline} · ${pendingText}` : s.offline;
    dot = "bg-amber";
  } else if (syncing || pending > 0) {
    text = pendingText ? `${s.syncing} · ${pendingText}` : s.syncing;
    dot = "bg-amber";
  } else {
    text = s.online;
    dot = "bg-payment";
  }

  if (conflicts > 0) {
    text = `${text} · ${formatPlural(locale, s.conflicts, conflicts)}`;
    dot = "bg-amber";
  }

  if (storeIssue === "local_only") text = `${text} · ${dict.storeNotice.localOnly}`;

  // Con tienda en caché y sesión aún por resolver, el botón se reserva (deshabilitado) para que no "salte".
  const reserveSync = !canSync && auth === "unknown" && expectSync && online;

  return (
    <>
    <div className="safe-x flex items-center justify-between gap-2 text-[11px] text-ink-muted" style={{ height: "var(--status-height)" }}>
      <div role="status" aria-live="polite" className="flex min-w-0 items-center gap-1.5">
        <span aria-hidden className={`size-1.5 shrink-0 rounded-full ${dot}`} />
        <span className="truncate">{text}</span>
        <InstallButton label={s.install} />
      </div>
      {canSync && online ? (
        <button
          type="button"
          onClick={syncNow}
          disabled={syncing}
          className="shrink-0 font-medium text-ink underline underline-offset-2 disabled:opacity-50"
        >
          {s.syncNow}
        </button>
      ) : reserveSync ? (
        <button type="button" disabled aria-hidden tabIndex={-1} className="shrink-0 font-medium text-ink underline underline-offset-2 opacity-50">
          {s.syncNow}
        </button>
      ) : auth === "signed_out" && online ? (
        <Link href={`/${locale}/login`} className="shrink-0 font-medium text-ink underline underline-offset-2">
          {dict.auth.signIn}
        </Link>
      ) : null}
    </div>
    {/* Nunca en silencio: si la descarga falla se ve el error exacto del servidor hasta que una descarga salga bien. */}
    {pullError && (
      <p role="alert" className="safe-x border-t border-line bg-debt-soft/40 py-1.5 text-[11px] text-ink">
        {s.pullError.replace("{error}", "")}
        <bdi dir="ltr" className="break-words font-mono">
          {pullError}
        </bdi>
      </p>
    )}
    </>
  );
}

export function AppShell({
  locale,
  dict,
  children,
}: {
  locale: Locale;
  dict: Dictionary;
  children: ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const { auth, storeIssue } = useSync();
  // ¿Los datos locales pertenecen a una cuenta? (undefined = aún leyendo). Sin dueño = uso local anónimo.
  const [owner, setOwner] = useState<string | null | undefined>(undefined);
  useEffect(() => watch(() => getDb().settings.get(SYNC_OWNER_KEY), (row) => setOwner(row?.value ?? null)), []);
  // Pantalla protegida sin sesión: NO se muestran datos locales de la cuenta (pueden ser de otra persona).
  const onLogin = pathname === `/${locale}/login`;
  const locked = auth === "signed_out" && !!owner && !onLogin;
  // Datos locales que NO son de la sesión/tienda actual (sesión cerrada con datos de cuenta, o conflicto de tienda):
  // el indicador no muestra ningún contador residual.
  const foreignData = (auth === "signed_out" && !!owner) || (auth === "signed_in" && storeIssue === "store_conflict");
  useEffect(() => {
    if (!locked) return;
    router.replace(`/${locale}/login`);
    router.refresh();
  }, [locked, locale, router]);

  // Página pública de pedido (la abre el cliente final): sin cabecera, estado ni navegación del comercio.
  if (pathname === `/${locale}/order`) {
    return <main className="mx-auto min-h-dvh max-w-xl px-4 py-4">{children}</main>;
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-xl flex-col">
      <header
        className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b border-line bg-paper safe-x"
        style={{ height: "var(--header-height)" }}
      >
        <span className="flex min-w-0 items-center gap-2">
          <BrandMark size={28} />
          <span className="truncate text-base font-semibold">{dict.appName}</span>
        </span>
        <div className="flex shrink-0 items-center gap-1">
          <SyncIndicator dict={dict} hidden={foreignData} />
          <LanguageSwitcher locale={locale} label={dict.language.label} />
          <SignOutButton dict={dict} locale={locale} />
        </div>
      </header>

      <div className="border-b border-line bg-paper">
        <SyncStatus locale={locale} dict={dict} />
      </div>
      <StoreNotice dict={dict} />

      <main className="safe-x flex-1 py-4" style={{ paddingBottom: "calc(var(--nav-height) + 1.5rem + env(safe-area-inset-bottom))" }}>
        {locked ? (
          <section role="alert" className="rounded-card border border-line bg-bone p-4 text-sm">
            <h1 className="font-semibold">{dict.auth.lockedTitle}</h1>
            <p className="mt-1 text-ink-muted">{dict.auth.lockedBody}</p>
            <Link href={`/${locale}/login`} className="mt-3 inline-flex min-h-11 items-center rounded-lg border border-line px-4 font-medium">
              {dict.auth.signIn}
            </Link>
          </section>
        ) : (
          children
        )}
      </main>

      <nav
        aria-label={dict.nav.label}
        className="fixed inset-x-0 bottom-0 z-10 border-t border-line bg-surface"
        style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
      >
        <ul className="mx-auto flex max-w-xl" style={{ height: "var(--nav-height)" }}>
          {destinations.map((d) => {
            const href = `/${locale}/${d}`;
            const active = pathname === href || pathname.startsWith(`${href}/`);
            return (
              <li key={d} className="flex-1">
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={`flex h-full flex-col items-center justify-center gap-0.5 text-[11px] ${
                    active ? "font-semibold text-ink" : "text-ink-muted"
                  }`}
                >
                  <svg
                    viewBox="0 0 24 24"
                    className="size-6"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth={active ? 2 : 1.5}
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    aria-hidden
                  >
                    <path d={icons[d]} />
                  </svg>
                  {dict.nav[d]}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </div>
  );
}
