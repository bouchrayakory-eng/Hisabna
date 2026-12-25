"use client";

import { useEffect, useState } from "react";

/** Evento no estándar de Chromium (Android/Chrome/Edge). iOS Safari no lo emite: allí se instala con "Compartir > Añadir a inicio". */
type BeforeInstallPromptEvent = Event & { prompt(): Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

/** Botón discreto "Instalar": solo aparece si el navegador ofrece instalar la app y aún no está instalada. */
export function InstallButton({ label }: { label: string }) {
  const [evt, setEvt] = useState<BeforeInstallPromptEvent | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault(); // sin mini-infobar: el usuario decide cuándo
      setEvt(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setEvt(null);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  if (!evt) return null;
  return (
    <button
      type="button"
      onClick={async () => {
        await evt.prompt();
        await evt.userChoice.catch(() => undefined);
        setEvt(null); // el evento solo se puede usar una vez
      }}
      className="shrink-0 font-medium text-ink underline underline-offset-2"
    >
      {label}
    </button>
  );
}
