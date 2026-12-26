"use client";

import { useSyncExternalStore } from "react";
import type { ThemeStrings } from "@/i18n/dictionaries";
import { readPref, setPref, subscribePref, THEME_PREFS } from "@/lib/theme";

/** Selector de apariencia: Sistema / Claro / Oscuro. Funciona offline (solo localStorage). */
export function ThemeSelector({ t }: { t: ThemeStrings }) {
  const pref = useSyncExternalStore(subscribePref, readPref, () => "system" as const);
  return (
    <div className="mt-6 rounded-card border border-line bg-bone p-3">
      <h2 className="text-sm font-semibold">{t.title}</h2>
      <div role="radiogroup" aria-label={t.title} className="mt-2 grid grid-cols-3 gap-1.5">
        {THEME_PREFS.map((p) => (
          <button
            key={p}
            type="button"
            role="radio"
            aria-checked={pref === p}
            onClick={() => setPref(p)}
            className={`min-h-11 truncate rounded-card border px-1 text-sm font-medium ${
              pref === p ? "border-ink bg-ink text-paper" : "border-line bg-paper text-ink-muted active:bg-bone-strong"
            }`}
          >
            {t[p]}
          </button>
        ))}
      </div>
    </div>
  );
}
