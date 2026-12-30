"use client";

import { useMemo, useState } from "react";
import type { AccountsStrings } from "@/i18n/dictionaries";
import { digitsOnly } from "@/lib/money";
import type { LocalCustomer } from "@/lib/offline/db";
import { makeMatcher } from "@/lib/search";
import { QuickCustomerForm } from "./QuickCustomerForm";

const MAX_RESULTS = 20;

type Props = {
  t: AccountsStrings;
  /** Clientes locales (viven en memoria: el filtro es instantáneo y funciona offline). */
  customers: readonly LocalCustomer[];
  onPick: (c: LocalCustomer) => void;
};

/**
 * Selector buscable por nombre o teléfono, con alta rápida si el cliente no existe.
 * Lo escrito en el buscador precarga el formulario: dígitos -> teléfono, texto -> nombre.
 */
export function CustomerPicker({ t, customers, onPick }: Props) {
  const [query, setQuery] = useState("");
  const [creating, setCreating] = useState(false);

  const results = useMemo(() => customers.filter(makeMatcher(query)).slice(0, MAX_RESULTS), [customers, query]);

  if (creating) {
    const q = query.trim();
    const looksLikePhone = q !== "" && /^[\d\s+()-]+$/.test(q.replace(/[٠-٩۰-۹]/g, "0")) && digitsOnly(q).length >= 6;
    return (
      <QuickCustomerForm
        t={t.newCustomer}
        customers={customers}
        initialName={looksLikePhone ? "" : q}
        initialPhone={looksLikePhone ? q : ""}
        onCreated={onPick}
        onUseExisting={onPick}
        onCancel={() => setCreating(false)}
      />
    );
  }

  return (
    <div>
      <input
        type="search"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        placeholder={t.pickCustomer}
        aria-label={t.customer}
        autoComplete="off"
        className="h-11 w-full rounded-card border border-line bg-bone px-3 text-base outline-none"
      />
      <ul className="mt-1 max-h-60 divide-y divide-line overflow-y-auto rounded-card border border-line bg-bone">
        {results.map((c) => (
          <li key={c.id}>
            <button
              type="button"
              onClick={() => onPick(c)}
              className="flex min-h-11 w-full items-center justify-between gap-2 px-3 text-start active:bg-bone-strong"
            >
              <bdi className="truncate text-sm">{c.name}</bdi>
              {c.phone !== "" && (
                <span dir="ltr" className="shrink-0 text-xs tabular-nums text-ink-muted [unicode-bidi:isolate]">
                  +{c.phone}
                </span>
              )}
            </button>
          </li>
        ))}
        {results.length === 0 && <li className="px-3 py-3 text-sm text-ink-muted">{t.noResults}</li>}
        <li>
          <button
            type="button"
            onClick={() => setCreating(true)}
            className="flex min-h-11 w-full items-center gap-1.5 px-3 text-start text-sm font-semibold active:bg-bone-strong"
          >
            <span aria-hidden className="text-lg leading-none">
              +
            </span>
            {t.newCustomer.open}
          </button>
        </li>
      </ul>
    </div>
  );
}
