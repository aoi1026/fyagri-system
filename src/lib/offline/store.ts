"use client";

import Dexie, { type Table } from "dexie";
import type { SyncOp } from "@/lib/sync-types";

/**
 * On-device store. Three jobs:
 *
 *  1. `outbox`   — durable queue of unsent mutations (the whole point).
 *  2. `photos`   — image blobs, queued separately because they are big and must
 *                  not block a 2 KB harvest record from syncing.
 *  3. `refdata`  — cached master data so the app is *usable* offline, not just
 *                  able to remember what you typed. A worker who scans a QR in a
 *                  dead spot still needs the house, lot, crop and task list.
 */

export type OutboxStatus = "pending" | "sending" | "failed";

export type OutboxRow = {
  clientUuid: string;
  kind: SyncOp["kind"];
  payload: SyncOp;
  createdAt: number;
  attempts: number;
  status: OutboxStatus;
  lastError?: string;
  /** Epoch ms before which we should not retry (exponential backoff). */
  nextAttemptAt: number;
};

export type PhotoRow = {
  clientUuid: string;
  blob: Blob;
  kind: string;
  houseId?: string | null;
  lotId?: string | null;
  sessionClientUuid?: string | null;
  qualityClientUuid?: string | null;
  caption?: string | null;
  takenAt: string;
  createdAt: number;
  attempts: number;
  nextAttemptAt: number;
  /**
   * Absent/"pending" while it is still being retried; "failed" once the server
   * has refused it outright or the retry budget is spent. A parked row is kept,
   * never deleted — the queue is the only copy of the image.
   */
  status?: OutboxStatus;
  lastError?: string;
};

export type RefRow = { key: string; value: unknown; updatedAt: number };

class FyagriDb extends Dexie {
  outbox!: Table<OutboxRow, string>;
  photos!: Table<PhotoRow, string>;
  refdata!: Table<RefRow, string>;

  constructor() {
    super("fyagri");
    this.version(1).stores({
      outbox: "clientUuid, createdAt, status, nextAttemptAt",
      photos: "clientUuid, createdAt, nextAttemptAt",
      refdata: "key, updatedAt",
    });
  }
}

/** Dexie touches IndexedDB at construction, so never build it during SSR. */
let _db: FyagriDb | null = null;
export function localDb(): FyagriDb {
  if (typeof window === "undefined") {
    throw new Error("localDb() is browser-only");
  }
  _db ??= new FyagriDb();
  return _db;
}

/** crypto.randomUUID needs a secure context; fall back for plain-HTTP field APs. */
export function newUuid(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) {
    return crypto.randomUUID();
  }
  return "u-" + Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 12);
}

const DEVICE_KEY = "fyagri_device_id";

/** Stable per-device id, so managers can tell which handset a record came from. */
export function deviceId(): string {
  if (typeof localStorage === "undefined") return "server";
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = newUuid();
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}

// --- reference data cache ---------------------------------------------------

export async function putRef<T>(key: string, value: T): Promise<void> {
  await localDb().refdata.put({ key, value, updatedAt: Date.now() });
}

export async function getRef<T>(key: string, maxAgeMs = 24 * 3600_000): Promise<T | null> {
  const row = await localDb().refdata.get(key);
  if (!row) return null;
  if (Date.now() - row.updatedAt > maxAgeMs) return null;
  return row.value as T;
}

/**
 * Read-through cache: try the network, fall back to whatever we last stored.
 * Deliberately fails *soft* — returning stale master data beats a blank screen
 * when someone is standing in a greenhouse with one bar of signal.
 */
export async function cachedFetch<T>(url: string, key: string, maxAgeMs?: number): Promise<T | null> {
  try {
    // `default`, not `no-store`: the reference endpoints send a validator and
    // `cache-control: no-cache`, so the browser still revalidates on every call
    // but a 304 costs a few hundred bytes instead of re-downloading 130 KB of
    // master data that changes about once a month. `no-store` made that
    // impossible by construction — the response was never kept to validate.
    const res = await fetch(url, { cache: "default" });
    if (res.ok) {
      const data = (await res.json()) as T;
      await putRef(key, data);
      return data;
    }
  } catch {
    // fall through to cache
  }
  return getRef<T>(key, maxAgeMs ?? Number.MAX_SAFE_INTEGER);
}
