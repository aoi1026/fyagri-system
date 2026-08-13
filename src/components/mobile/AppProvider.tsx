"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  useSyncExternalStore,
} from "react";
import type { Lang } from "@prisma/client";
import { makeT, type Translator } from "@/lib/i18n";
import { loadBootstrap, cachedBootstrap, type Bootstrap } from "@/lib/offline/bootstrap";
import { flush, isOnline, pendingCount, startAutoSync, subscribe } from "@/lib/offline/outbox";
import { flushPhotos, pendingPhotoCount } from "@/lib/offline/photos";
import {
  getActive,
  getActiveServer,
  subscribeActive,
  type ActiveSession,
} from "@/lib/offline/session-state";

type Ctx = {
  boot: Bootstrap | null;
  ready: boolean;
  lang: Lang;
  setLang: (l: Lang) => void;
  t: Translator;
  online: boolean;
  pending: number;
  syncing: boolean;
  active: ActiveSession | null;
  refresh: () => Promise<void>;
  syncNow: () => Promise<void>;
};

const AppCtx = createContext<Ctx | null>(null);

export function useApp(): Ctx {
  const ctx = useContext(AppCtx);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}

export function AppProvider({
  initialLang,
  children,
}: {
  initialLang: Lang;
  children: React.ReactNode;
}) {
  const [boot, setBoot] = useState<Bootstrap | null>(null);
  const [ready, setReady] = useState(false);
  const [lang, setLangState] = useState<Lang>(initialLang);
  const [online, setOnline] = useState(true);
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const active = useSyncExternalStore(subscribeActive, getActive, getActiveServer);

  // Paint from cache first, then refresh from the network. A worker opening the
  // app in a greenhouse sees their houses immediately instead of a spinner that
  // may never resolve.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      const cached = await cachedBootstrap();
      if (cached && !cancelled) {
        setBoot(cached);
        setReady(true);
      }
      const fresh = await loadBootstrap();
      if (fresh && !cancelled) setBoot(fresh);
      if (!cancelled) setReady(true);
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // The worker's saved language wins once bootstrap lands, unless they've
  // overridden it on this device in this session.
  const [langTouched, setLangTouched] = useState(false);
  useEffect(() => {
    if (boot?.worker && !langTouched) setLangState(boot.worker.lang);
  }, [boot, langTouched]);

  const setLang = useCallback((l: Lang) => {
    setLangTouched(true);
    setLangState(l);
  }, []);

  const recount = useCallback(async () => {
    const [ops, photos] = await Promise.all([pendingCount(), pendingPhotoCount()]);
    setPending(ops + photos);
  }, []);

  useEffect(() => {
    setOnline(isOnline());
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener("online", on);
    window.addEventListener("offline", off);

    const unsubOutbox = subscribe(() => void recount());
    const stop = startAutoSync();
    void recount();

    // Photos ride the same cadence but on their own (slower) queue.
    const photoTimer = setInterval(() => {
      void flushPhotos().then(recount);
    }, 30_000);

    // Service worker asks us to drain when the OS reports connectivity is back.
    const onMessage = (e: MessageEvent) => {
      if (e.data?.type === "FLUSH_OUTBOX") void flush().then(recount);
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);

    return () => {
      window.removeEventListener("online", on);
      window.removeEventListener("offline", off);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
      clearInterval(photoTimer);
      unsubOutbox();
      stop();
    };
  }, [recount]);

  const syncNow = useCallback(async () => {
    setSyncing(true);
    try {
      await flush();
      await flushPhotos();
      await recount();
    } finally {
      setSyncing(false);
    }
  }, [recount]);

  const refresh = useCallback(async () => {
    const fresh = await loadBootstrap();
    if (fresh) setBoot(fresh);
  }, []);

  const value = useMemo<Ctx>(
    () => ({
      boot, ready, lang, setLang, t: makeT(lang),
      online, pending, syncing, active, refresh, syncNow,
    }),
    [boot, ready, lang, setLang, online, pending, syncing, active, refresh, syncNow],
  );

  return <AppCtx.Provider value={value}>{children}</AppCtx.Provider>;
}
