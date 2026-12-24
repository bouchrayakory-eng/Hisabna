"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { dirOf, localeMeta, locales, type Locale } from "@/i18n/config";

function swapLocale(pathname: string, next: Locale) {
  const rest = pathname.replace(/^\/(ar|fr|es)(?=\/|$)/, "");
  return `/${next}${rest || ""}`;
}

export function LanguageSwitcher({ locale, label }: { locale: Locale; label: string }) {
  const pathname = usePathname();

  return (
    // dir="ltr" fijo: el orden AR · FR · ES no se invierte en RTL, así los botones no "saltan".
    <div role="group" aria-label={label} dir="ltr" className="hairline inline-flex overflow-hidden rounded-full bg-paper text-xs">
      {locales.map((l) => {
        const active = l === locale;
        return (
          <Link
            key={l}
            href={swapLocale(pathname, l)}
            hrefLang={l}
            lang={l}
            aria-current={active ? "true" : undefined}
            aria-label={localeMeta[l].name}
            onClick={() => {
              // Actualiza ya lang/dir para evitar un parpadeo mientras llega el nuevo árbol.
              document.documentElement.lang = l;
              document.documentElement.dir = dirOf(l);
              document.cookie = `NEXT_LOCALE=${l}; path=/; max-age=31536000; samesite=lax`;
            }}
            className={`px-2.5 py-1 font-semibold tracking-wide ${
              active ? "bg-ink text-paper" : "text-ink-muted hover:bg-bone-strong"
            }`}
          >
            {localeMeta[l].label}
          </Link>
        );
      })}
    </div>
  );
}
