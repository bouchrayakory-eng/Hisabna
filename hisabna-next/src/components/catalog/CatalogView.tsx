"use client";

import { useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { MoneyText } from "@/components/MoneyText";
import { ExportSection } from "@/components/ExportSection";
import { ThemeSelector } from "@/components/ThemeSelector";
import { useSync } from "@/components/sync-context";
import Link from "next/link";
import { useConfirm } from "@/components/ui/ConfirmSheet";
import { locales, localeMeta, type Locale } from "@/i18n/config";
import type { CatalogStrings } from "@/i18n/dictionaries";
import { getDb, watch, type LocalProduct } from "@/lib/offline/db";
import { archiveProduct, ProductError, restoreProduct, saveProduct } from "@/lib/offline/catalog";
import { setSetting, useShopSettings } from "@/lib/offline/settings";
import { digitsOnly, normalizePhone, parseAmount } from "@/lib/money";
import { buildCatalogLink } from "@/lib/orderLink";
import { normalizeText } from "@/lib/search";
import { countPendingAudit } from "@/lib/offline/audit";
import { flushAuditRemote } from "@/lib/supabase/auditSync";
import { currentUserId } from "@/lib/supabase/session";

const inputCls = "h-11 w-full rounded-card border border-line bg-bone px-3 text-base outline-none";

async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

export function CatalogView({ locale, t }: { locale: Locale; t: CatalogStrings }) {
  const [products, setProducts] = useState<LocalProduct[] | null>(null);
  const [view, setView] = useState<"active" | "archived">("active");
  const [query, setQuery] = useState("");
  const { pending } = useSync();
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const [error, setError] = useState<string | null>(null);
  const savingRef = useRef(false);
  const nameRef = useRef<HTMLInputElement>(null);
  // Baja lógica con "Deshacer" breve: el producto se archiva ya, pero se puede reactivar unos segundos.
  const [undo, setUndo] = useState<{ id: string; name: string } | null>(null);
  const [auditPending, setAuditPending] = useState(0);
  useEffect(() => watch(() => countPendingAudit(getDb()), setAuditPending), []);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(undoTimer.current), []);

  // Nada se archiva hasta confirmar en el diálogo (Cancelar tiene el foco por defecto).
  const { ask, dialog: confirmDialog } = useConfirm();
  const [archiving, setArchiving] = useState(false);

  async function onArchive(p: LocalProduct) {
    if (archiving) return;
    const ok = await ask({
      title: t.confirmArchiveTitle,
      body: (
        <>
          <bdi className="font-semibold text-ink">{p.name}</bdi>
          <br />
          {t.confirmArchiveBody.replace("{name}", p.name)}
        </>
      ),
      confirmLabel: t.confirmArchive,
      cancelLabel: t.cancel,
      tone: "danger",
    });
    if (!ok) return;
    setArchiving(true);
    try {
      await archiveProduct(p.id, Date.now(), getDb(), { actorUserId: await currentUserId() });
    } catch {
      setError(t.errors.generic);
      return;
    } finally {
      setArchiving(false);
    }
    void flushAuditRemote(); // registro de auditoría: sube si hay sesión; si no, queda en la cola local
    if (editingId === p.id) resetForm();
    clearTimeout(undoTimer.current);
    setUndo({ id: p.id, name: p.name });
    undoTimer.current = setTimeout(() => setUndo(null), 6000);
  }

  async function onUndo() {
    if (!undo) return;
    clearTimeout(undoTimer.current);
    const { id } = undo;
    setUndo(null);
    await restoreProduct(id);
  }

  // Los booleanos no son indexables en IndexedDB: se filtra en memoria.
  useEffect(() => watch(() => getDb().products.toArray(), setProducts), []);
  // Error exacto del último intento de subir productos (nunca silencioso): se ve aquí hasta que se resuelva.
  const [syncError, setSyncError] = useState<string | null>(null);
  useEffect(
    () =>
      watch(
        async () => (await getDb().sync_queue.where("[entity+status]").anyOf([["product", "pending"], ["product", "conflict"], ["stock", "pending"], ["stock", "conflict"]]).filter((i) => i.lastError !== null).first())?.lastError ?? null,
        setSyncError,
      ),
    [],
  );

  const active = useMemo(() => (products ?? []).filter((p) => p.active), [products]);
  const archivedCount = (products?.length ?? 0) - active.length;
  // El enlace de pedido solo ofrece productos activos.
  const sorted = useMemo(() => [...active].sort((a, b) => a.name.localeCompare(b.name)), [active]);
  const shown = useMemo(() => {
    const q = normalizeText(query);
    return (products ?? [])
      .filter((p) => p.active === (view === "active") && (q === "" || normalizeText(p.name).includes(q)))
      .sort((a, b) => a.name.localeCompare(b.name));
  }, [products, view, query]);

  async function onRestore(p: LocalProduct) {
    try {
      await restoreProduct(p.id);
    } catch {
      setError(t.errors.generic);
    }
  }

  function resetForm() {
    setEditingId(null);
    setName("");
    setPrice("");
    setStock("");
    setError(null);
  }

  function startEdit(p: LocalProduct) {
    setEditingId(p.id);
    setName(p.name);
    setPrice(String(p.price));
    setStock(p.stock === null ? "" : String(p.stock));
    setError(null);
    nameRef.current?.focus();
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (savingRef.current) return;
    const stockDigits = digitsOnly(stock);
    const parsedPrice = parseAmount(price);
    savingRef.current = true;
    try {
      await saveProduct({
        id: editingId ?? undefined,
        name,
        price: parsedPrice ?? 0,
        stock: stockDigits === "" ? null : Number(stockDigits),
      });
      resetForm();
      nameRef.current?.focus(); // alta rápida: listo para el siguiente producto
    } catch (err) {
      setError(err instanceof ProductError ? t.errors[err.code] : t.errors.generic);
    } finally {
      savingRef.current = false;
    }
  }

  return (
    <section>
      <h1 className="text-xl font-semibold">{t.title}</h1>

      <form onSubmit={onSubmit} className="mt-3 rounded-card border border-line bg-bone p-3" noValidate>
        <h2 className="text-sm font-semibold">{editingId ? t.editTitle : t.addTitle}</h2>
        <input
          ref={nameRef}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          placeholder={t.name}
          aria-label={t.name}
          maxLength={80}
          autoComplete="off"
          className={`${inputCls} mt-2 bg-paper`}
        />
        <div className="mt-2 grid grid-cols-2 gap-2">
          <input
            value={price}
            onChange={(e) => {
              setPrice(digitsOnly(e.target.value).slice(0, 9));
              setError(null);
            }}
            inputMode="numeric"
            dir="ltr"
            placeholder={t.price}
            aria-label={t.price}
            autoComplete="off"
            className={`${inputCls} bg-paper`}
          />
          <input
            value={stock}
            onChange={(e) => {
              setStock(digitsOnly(e.target.value).slice(0, 7));
              setError(null);
            }}
            inputMode="numeric"
            dir="ltr"
            placeholder={t.stockOptional}
            aria-label={t.stockOptional}
            autoComplete="off"
            className={`${inputCls} bg-paper`}
          />
        </div>
        <p role="alert" className="min-h-5 pt-1.5 text-sm text-debt">
          {error}
        </p>
        <div className="flex gap-2">
          <button type="submit" className="min-h-[52px] flex-1 rounded-card bg-primary text-base font-semibold text-primary-ink active:opacity-90">
            {editingId ? t.saveChanges : t.add}
          </button>
          {editingId && (
            <button type="button" onClick={resetForm} className="min-h-[52px] rounded-card border border-line px-4 text-sm font-medium">
              {t.cancel}
            </button>
          )}
        </div>
      </form>

      {undo && (
        <div role="status" className="mt-3 flex items-center justify-between gap-3 rounded-card border border-line bg-ink px-3 text-sm text-paper">
          <bdi className="min-w-0 truncate py-2">{t.archived.replace("{name}", undo.name)}</bdi>
          <button type="button" onClick={() => void onUndo()} className="min-h-11 shrink-0 px-2 font-semibold underline">
            {t.undo}
          </button>
        </div>
      )}

      {confirmDialog}

      {syncError && (
        <p role="alert" className="mt-3 rounded-card border border-line bg-amber px-3 py-2 text-xs text-on-amber">
          {t.syncError}: <bdi dir="ltr" className="font-mono">{syncError}</bdi>
        </p>
      )}

      {pending > 0 && (
        <p role="status" className="mt-3 rounded-card border border-line bg-bone px-3 py-2 text-xs tabular-nums text-ink-muted">
          {t.queuePending.replace("{count}", String(pending))}
        </p>
      )}

      {/* Activos / Archivados (con contador) y buscador */}
      <div role="radiogroup" aria-label={t.title} className="mt-3 grid grid-cols-2 gap-1 rounded-card border border-line bg-bone p-1">
        {(["active", "archived"] as const).map((v) => (
          <button
            key={v}
            type="button"
            role="radio"
            aria-checked={view === v}
            onClick={() => setView(v)}
            className={`flex min-h-11 items-center justify-center gap-1.5 rounded-md px-2 text-sm font-medium ${
              view === v ? "bg-primary text-primary-ink" : "text-ink-muted active:bg-bone-strong"
            }`}
          >
            <span className="truncate">{t.filters[v]}</span>
            <span dir="ltr" className="font-bold tabular-nums">
              {v === "active" ? active.length : archivedCount}
            </span>
          </button>
        ))}
      </div>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t.searchPlaceholder}
        aria-label={t.searchLabel}
        autoComplete="off"
        className={`${inputCls} mt-2`}
      />

      {products !== null && (
        <ul className="mt-3 divide-y divide-line overflow-hidden rounded-card border border-line bg-bone">
          {shown.map((p) =>
            p.active ? (
              <li key={p.id} className="flex items-stretch">
                {/* Toda la fila edita (acción frecuente); archivar queda aparte, discreto y con confirmación. */}
                <button
                  type="button"
                  onClick={() => startEdit(p)}
                  aria-label={`${t.edit}: ${p.name}`}
                  className="flex min-h-14 min-w-0 flex-1 items-center justify-between gap-3 px-3 py-2 text-start active:bg-bone-strong"
                >
                  <span className="min-w-0">
                    <bdi className="block truncate text-base font-semibold leading-tight">{p.name}</bdi>
                    {p.stock !== null && (
                      <span className={`block text-xs leading-tight tabular-nums ${p.stock === 0 ? "text-debt" : "text-ink-muted"}`}>
                        {p.stock === 0 ? t.outOfStock : t.inStock.replace("{count}", String(p.stock))}
                      </span>
                    )}
                  </span>
                  <MoneyText amount={p.price} locale={locale} className="shrink-0 text-base font-bold" />
                </button>
                <button
                  type="button"
                  onClick={() => void onArchive(p)}
                  aria-label={`${t.remove}: ${p.name}`}
                  title={t.remove}
                  className="grid w-11 shrink-0 place-items-center border-s border-line text-ink-muted/60 active:bg-bone-strong active:text-ink"
                >
                  <svg viewBox="0 0 24 24" className="size-5" fill="none" stroke="currentColor" strokeWidth={1.5} strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                    <path d="M4 5h16v4H4V5Zm1 4v10h14V9M10 13h4" />
                  </svg>
                </button>
              </li>
            ) : (
              <li key={p.id} className="flex min-h-14 items-center justify-between gap-3 px-3 py-2">
                <span className="min-w-0">
                  <bdi className="block truncate text-base font-medium leading-tight text-ink-muted">{p.name}</bdi>
                  <span className="mt-0.5 inline-flex items-center gap-2 text-xs text-ink-muted">
                    <span className="rounded-full border border-line bg-paper px-2 font-semibold leading-5">{t.archivedBadge}</span>
                    <MoneyText amount={p.price} locale={locale} className="text-xs" />
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => void onRestore(p)}
                  aria-label={`${t.restore}: ${p.name}`}
                  className="min-h-11 shrink-0 rounded-card border border-line bg-paper px-3 text-sm font-semibold active:bg-bone-strong"
                >
                  {t.restore}
                </button>
              </li>
            ),
          )}
          {shown.length === 0 && (
            <li className="px-3 py-6 text-center text-sm text-ink-muted">
              {query.trim() !== "" ? t.noResults : view === "archived" ? t.emptyArchived : t.empty}
            </li>
          )}
        </ul>
      )}

      <SharePanel locale={locale} t={t} products={sorted} />

      <ThemeSelector t={t.theme} />

      <ExportSection t={t.exportData} />

      <Link
        href={`/${locale}/audit`}
        className="mt-4 flex min-h-12 items-center justify-between rounded-card border border-line bg-bone px-3 text-sm font-medium active:bg-bone-strong"
      >
        {t.auditLink}
        <span className="flex items-center gap-2 text-xs tabular-nums text-ink-muted">
          {auditPending > 0 && <span>{t.auditPending.replace("{count}", String(auditPending))}</span>}
          <span aria-hidden className="text-base rtl:-scale-x-100">
            ›
          </span>
        </span>
      </Link>
    </section>
  );
}

function SharePanel({ locale, t, products }: { locale: Locale; t: CatalogStrings; products: LocalProduct[] }) {
  const settings = useShopSettings();
  const [shopName, setShopName] = useState("");
  const [shopPhone, setShopPhone] = useState("");
  const [lang, setLang] = useState<Locale>(locale);
  const [msg, setMsg] = useState<string | null>(null);
  const loaded = useRef(false);

  // Rellena el formulario una sola vez con lo guardado; después manda lo que se teclea.
  useEffect(() => {
    if (!settings.ready || loaded.current) return;
    loaded.current = true;
    setShopName(settings.shopName === "Hisabna" ? "" : settings.shopName);
    setShopPhone(settings.shopPhone);
  }, [settings]);

  useEffect(() => {
    if (!msg) return;
    const id = setTimeout(() => setMsg(null), 2500);
    return () => clearTimeout(id);
  }, [msg]);

  const phone = normalizePhone(shopPhone);
  const bankily = settings.bankilyPhone ? normalizePhone(settings.bankilyPhone) : null;
  const sellable = products.filter((p) => p.stock === null || p.stock > 0);

  function buildLink(): string | null {
    if (phone === null) {
      setMsg(t.needPhone);
      return null;
    }
    if (sellable.length === 0) {
      setMsg(t.needProducts);
      return null;
    }
    return buildCatalogLink(window.location.origin, lang, {
      v: 1,
      n: settings.shopName,
      p: phone,
      ...(bankily ? { b: bankily } : {}),
      i: sellable.map((p) => [p.id, p.name, p.price, p.stock]),
    });
  }

  async function onCopy() {
    const link = buildLink();
    if (link) setMsg((await copyText(link)) ? t.linkCopied : link);
  }

  function onShare() {
    const link = buildLink();
    if (!link) return;
    const text = `${settings.shopName}\n${t.shareMessage}\n${link}`;
    window.open(`https://wa.me/?text=${encodeURIComponent(text)}`, "_blank", "noopener,noreferrer");
  }

  return (
    <div className="mt-6 rounded-card border border-line bg-bone p-3">
      <h2 className="text-sm font-semibold">{t.shareTitle}</h2>
      <input
        value={shopName}
        onChange={(e) => setShopName(e.target.value)}
        onBlur={() => void setSetting("shopName", shopName.trim())}
        placeholder={t.shopName}
        aria-label={t.shopName}
        maxLength={80}
        className={`${inputCls} mt-2 bg-paper`}
      />
      <input
        value={shopPhone}
        onChange={(e) => setShopPhone(e.target.value)}
        onBlur={() => void setSetting("shopPhone", phone ?? shopPhone.trim())}
        inputMode="tel"
        dir="ltr"
        placeholder={`${t.shopPhone} · ${t.shopPhoneHint}`}
        aria-label={t.shopPhone}
        className={`${inputCls} mt-2 bg-paper`}
      />
      <div role="radiogroup" aria-label={t.linkLanguage} className="mt-2 grid grid-cols-3 gap-1.5">
        {locales.map((l) => (
          <button
            key={l}
            type="button"
            role="radio"
            aria-checked={lang === l}
            onClick={() => setLang(l)}
            className={`min-h-11 rounded-card border text-sm font-medium ${
              lang === l ? "border-ink bg-ink text-paper" : "border-line bg-paper text-ink-muted"
            }`}
          >
            {localeMeta[l].name}
          </button>
        ))}
      </div>
      <div className="mt-2 grid grid-cols-2 gap-2">
        <button type="button" onClick={onCopy} className="min-h-[52px] rounded-card border border-line bg-paper text-sm font-semibold active:bg-bone-strong">
          {t.copyLink}
        </button>
        <button type="button" onClick={onShare} className="min-h-[52px] rounded-card bg-payment text-sm font-semibold text-white active:opacity-90">
          {t.shareWhatsApp}
        </button>
      </div>
      <p role="status" className="min-h-5 break-all pt-1.5 text-sm text-ink-muted">
        {msg}
      </p>
    </div>
  );
}
