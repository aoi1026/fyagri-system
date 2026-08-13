"use client";

import type { SyncOp, SyncResponse } from "@/lib/sync-types";
import { localDb, deviceId, type OutboxRow } from "./store";

/**
 * The outbox: enqueue-then-flush. UI code calls `enqueue()` and immediately
 * shows success — the record is durably in IndexedDB, so from the worker's
 * point of view it *is* saved. Whether the server has it yet is our problem,
 * not theirs. This is what makes the app feel instant on a bad connection.
 */

const MAX_ATTEMPTS = 12;
const BATCH = 50;

type Listener = () => void;
const listeners = new Set<Listener>();

let flushing = false;
let timer: ReturnType<typeof setInterval> | null = null;

export function subscribe(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function emit() {
  listeners.forEach((l) => l());
}

/** Exponential backoff, capped at 5 minutes, so a poisoned op stops hammering. */
function backoffMs(attempts: number): number {
  return Math.min(5 * 60_000, 1000 * 2 ** Math.min(attempts, 8));
}

export async function enqueue(op: SyncOp): Promise<void> {
  await localDb().outbox.put({
    clientUuid: op.clientUuid,
    kind: op.kind,
    payload: op,
    createdAt: Date.now(),
    attempts: 0,
    status: "pending",
    nextAttemptAt: 0,
  });
  emit();
  void flush();
}

export async function pendingCount(): Promise<number> {
  return localDb().outbox.count();
}

export async function pendingRows(): Promise<OutboxRow[]> {
  return localDb().outbox.orderBy("createdAt").toArray();
}

export function isOnline(): boolean {
  return typeof navigator === "undefined" ? true : navigator.onLine;
}

/**
 * Send everything that is due. Ordering is critical: ops are sent oldest-first
 * because END_WORK and HARVEST reference the START_WORK that preceded them.
 * If a start op is still stuck, its dependants come back `failed` and simply
 * wait for the next pass rather than being discarded.
 */
export async function flush(): Promise<{ sent: number; failed: number } | null> {
  if (flushing || !isOnline()) return null;
  flushing = true;
  emit();

  try {
    const now = Date.now();
    const due = (await localDb().outbox.orderBy("createdAt").toArray())
      .filter((r) => r.nextAttemptAt <= now)
      .slice(0, BATCH);

    if (due.length === 0) return { sent: 0, failed: 0 };

    const res = await fetch("/api/sync", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ deviceId: deviceId(), ops: due.map((r) => r.payload) }),
      keepalive: true,
    });

    if (!res.ok) {
      // Whole-batch failure (offline, 500, auth). Back everything off together;
      // do NOT count it against per-op attempts, since nothing was rejected on
      // its merits and we'd otherwise burn through the retry budget on an outage.
      const retryAt = Date.now() + backoffMs(1);
      await localDb().transaction("rw", localDb().outbox, async () => {
        for (const r of due) {
          await localDb().outbox.update(r.clientUuid, {
            status: "pending",
            nextAttemptAt: retryAt,
            lastError: `HTTP ${res.status}`,
          });
        }
      });
      return { sent: 0, failed: due.length };
    }

    const body = (await res.json()) as SyncResponse;
    const byUuid = new Map(body.results.map((r) => [r.clientUuid, r]));
    let sent = 0;
    let failed = 0;

    await localDb().transaction("rw", localDb().outbox, async () => {
      for (const row of due) {
        const result = byUuid.get(row.clientUuid);
        if (result?.status === "ok") {
          await localDb().outbox.delete(row.clientUuid);
          sent++;
          continue;
        }
        failed++;
        const attempts = row.attempts + 1;
        if (attempts >= MAX_ATTEMPTS) {
          // Give up retrying but keep the row: a manager can still recover it,
          // and silently deleting a worker's harvest record is unacceptable.
          await localDb().outbox.update(row.clientUuid, {
            attempts,
            status: "failed",
            lastError: result?.error ?? "no result returned",
            nextAttemptAt: Number.MAX_SAFE_INTEGER,
          });
        } else {
          await localDb().outbox.update(row.clientUuid, {
            attempts,
            status: "pending",
            lastError: result?.error ?? "no result returned",
            nextAttemptAt: Date.now() + backoffMs(attempts),
          });
        }
      }
    });

    emit();
    // Drain the rest of a long queue rather than waiting for the next tick.
    if (sent > 0 && (await pendingCount()) > 0) void flush();
    return { sent, failed };
  } catch {
    return null;
  } finally {
    flushing = false;
    emit();
  }
}

export function isFlushing(): boolean {
  return flushing;
}

/** Wire up automatic flushing. Idempotent; safe to call from a provider mount. */
export function startAutoSync(intervalMs = 20_000): () => void {
  if (typeof window === "undefined") return () => {};

  const onOnline = () => void flush();
  const onVisible = () => {
    if (document.visibilityState === "visible") void flush();
  };

  window.addEventListener("online", onOnline);
  document.addEventListener("visibilitychange", onVisible);
  timer ??= setInterval(() => void flush(), intervalMs);
  void flush();

  return () => {
    window.removeEventListener("online", onOnline);
    document.removeEventListener("visibilitychange", onVisible);
    if (timer) {
      clearInterval(timer);
      timer = null;
    }
  };
}
