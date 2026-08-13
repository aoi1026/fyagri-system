"use client";

/**
 * The currently-running work session, held on the device.
 *
 * It lives in localStorage rather than server state on purpose: a worker can
 * start a task in a dead spot, work for two hours, and end it still offline.
 * The server may not learn the session exists until long after it finished, so
 * the phone must be the source of truth while it is running.
 *
 * Synchronous reads matter here — the timer has to paint on first frame, and an
 * async IndexedDB read would flash "no active work" at someone who is working.
 */

const KEY = "fyagri_active_session";

export type ActiveSession = {
  clientUuid: string;
  houseId: string;
  houseCode: string;
  lotId: string | null;
  taskTypeId: string;
  assignmentId: string | null;
  startedAt: string; // ISO
  breakMin: number;
  /** Running harvest total, in the crop's native unit, for on-screen feedback. */
  harvestTotal: number;
  photoCount: number;
};

const listeners = new Set<() => void>();

function emit() {
  listeners.forEach((l) => l());
}

export function subscribeActive(fn: () => void): () => void {
  listeners.add(fn);
  // Another tab (or the resume flow) may have changed it.
  const onStorage = (e: StorageEvent) => {
    if (e.key === KEY) fn();
  };
  window.addEventListener("storage", onStorage);
  return () => {
    listeners.delete(fn);
    window.removeEventListener("storage", onStorage);
  };
}

let cache: { raw: string | null; parsed: ActiveSession | null } = { raw: null, parsed: null };

export function getActive(): ActiveSession | null {
  if (typeof localStorage === "undefined") return null;
  const raw = localStorage.getItem(KEY);
  // useSyncExternalStore compares by reference, so returning a fresh object each
  // read would loop forever. Parse only when the underlying string changed.
  if (raw === cache.raw) return cache.parsed;
  let parsed: ActiveSession | null = null;
  try {
    parsed = raw ? (JSON.parse(raw) as ActiveSession) : null;
  } catch {
    parsed = null;
  }
  cache = { raw, parsed };
  return parsed;
}

export function setActive(s: ActiveSession | null): void {
  if (typeof localStorage === "undefined") return;
  if (s) localStorage.setItem(KEY, JSON.stringify(s));
  else localStorage.removeItem(KEY);
  emit();
}

export function patchActive(patch: Partial<ActiveSession>): void {
  const cur = getActive();
  if (!cur) return;
  setActive({ ...cur, ...patch });
}

/** Server snapshot for useSyncExternalStore — SSR has no active session. */
export function getActiveServer(): ActiveSession | null {
  return null;
}
