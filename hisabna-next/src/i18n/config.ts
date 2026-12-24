export const locales = ["ar", "fr", "es"] as const;
export type Locale = (typeof locales)[number];
export const defaultLocale: Locale = "es";

export const localeMeta: Record<
  Locale,
  { label: string; name: string; dir: "rtl" | "ltr"; numberLocale: string }
> = {
  // numberLocale fuerza dígitos latinos (nu-latn) para que los importes sean coherentes en los 3 idiomas.
  ar: { label: "AR", name: "العربية", dir: "rtl", numberLocale: "ar-MR-u-nu-latn" },
  fr: { label: "FR", name: "Français", dir: "ltr", numberLocale: "fr-FR" },
  es: { label: "ES", name: "Español", dir: "ltr", numberLocale: "es-ES" },
};

export function isLocale(value: string): value is Locale {
  return (locales as readonly string[]).includes(value);
}

export function dirOf(locale: Locale): "rtl" | "ltr" {
  return localeMeta[locale].dir;
}
