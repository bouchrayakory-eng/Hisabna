"use client";

import { useEffect } from "react";
import { applyTheme, readPref, THEME_KEY } from "@/lib/theme";

/**
 * Mantiene el tema al día tras la carga: fija <meta theme-color> (y lo restaura si Next lo reescribe al navegar), sigue los cambios del sistema mientras la
 * preferencia es "Sistema" y sincroniza otras pestañas. (El primer pintado lo resuelve el script inline.)
 */
export function ThemeSync() {
  useEffect(() => {
    applyTheme(readPref());
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const onSystem = () => {
      if (readPref() === "system") applyTheme("system");
    };
    const onStorage = (e: StorageEvent) => {
      if (e.key === THEME_KEY || e.key === null) applyTheme(readPref());
    };
    // Next reescribe <meta name="theme-color"> (valor estático del viewport) al navegar entre páginas:
    // se reaplica el color del tema activo cada vez que cambie algo en <head>.
    const observer = new MutationObserver(() => applyTheme(readPref()));
    observer.observe(document.head, { childList: true, subtree: true, attributes: true, attributeFilter: ["content", "name"] });
    mq.addEventListener("change", onSystem);
    window.addEventListener("storage", onStorage);
    return () => {
      observer.disconnect();
      mq.removeEventListener("change", onSystem);
      window.removeEventListener("storage", onStorage);
    };
  }, []);
  return null;
}
