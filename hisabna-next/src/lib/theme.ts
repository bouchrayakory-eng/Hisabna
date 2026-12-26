export const THEME_KEY = "hisabna.theme";
export type ThemePref = "system" | "light" | "dark";
export type ResolvedTheme = "light" | "dark";
export const THEME_PREFS: readonly ThemePref[] = ["system", "light", "dark"];

/** Color de la barra del navegador / PWA por tema. */
export const THEME_COLORS: Record<ResolvedTheme, string> = { light: "#0f5c4c", dark: "#0f1412" };

export const parsePref = (raw: string | null | undefined): ThemePref => (raw === "light" || raw === "dark" ? raw : "system");
export const resolveTheme = (pref: ThemePref, systemDark: boolean): ResolvedTheme =>
  pref === "dark" || (pref === "system" && systemDark) ? "dark" : "light";

/**
 * Script inline (se ejecuta antes del primer pintado: sin parpadeo y sin red). Duplica a propósito la lógica de
 * parsePref/resolveTheme porque no puede importar módulos. Si localStorage falla, queda el tema claro.
 */
export const THEME_INIT_SCRIPT = `(function(){try{var p=localStorage.getItem(${JSON.stringify(THEME_KEY)});var d=p==="dark"||(p!=="light"&&matchMedia("(prefers-color-scheme: dark)").matches);document.documentElement.setAttribute("data-theme",d?"dark":"light")}catch(e){}})()`;

export function readPref(): ThemePref {
  try {
    return parsePref(localStorage.getItem(THEME_KEY));
  } catch {
    return "system";
  }
}

const systemDark = () => typeof matchMedia === "function" && matchMedia("(prefers-color-scheme: dark)").matches;

/** Aplica el tema resuelto al documento y a <meta name="theme-color">. */
export function applyTheme(pref: ThemePref): ResolvedTheme {
  const resolved = resolveTheme(pref, systemDark());
  document.documentElement.setAttribute("data-theme", resolved);
  document.querySelector('meta[name="theme-color"]')?.setAttribute("content", THEME_COLORS[resolved]);
  return resolved;
}

const listeners = new Set<() => void>();

/** Guarda la preferencia (si localStorage falla, igualmente se aplica en esta sesión) y avisa a los selectores. */
export function setPref(pref: ThemePref): void {
  try {
    if (pref === "system") localStorage.removeItem(THEME_KEY);
    else localStorage.setItem(THEME_KEY, pref);
  } catch {
    /* sin almacenamiento: el cambio dura hasta recargar */
  }
  applyTheme(pref);
  listeners.forEach((l) => l());
}

export function subscribePref(cb: () => void): () => void {
  listeners.add(cb);
  return () => void listeners.delete(cb);
}
