"use client";

import { useEffect } from "react";

/** Registra el SW solo en producción: en dev cachearía bundles obsoletos. */
export function ServiceWorkerRegister() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !window.isSecureContext || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch((err) => {
      console.warn("SW registration failed", err);
    });
  }, []);
  return null;
}
