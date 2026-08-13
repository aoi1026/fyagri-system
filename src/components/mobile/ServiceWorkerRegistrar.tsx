"use client";

import { useEffect } from "react";

/** Registers the PWA service worker. No-ops where unsupported (older iOS). */
export function ServiceWorkerRegistrar() {
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    // Registration failures must stay silent — the app is fully functional
    // without a service worker; it just loses cold-start offline navigation.
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {});
  }, []);
  return null;
}
