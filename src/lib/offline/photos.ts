"use client";

import { localDb, newUuid, type PhotoRow } from "./store";
import { isOnline } from "./outbox";

/**
 * Photo queue. Separate from the op outbox because images are two orders of
 * magnitude larger — a queued 3 MB JPEG must never hold up a harvest record,
 * and it deserves a slower, gentler retry cadence.
 *
 * Images are downscaled on-device before they are ever stored. Field phones
 * shoot 4000px 4 MB frames; for "what did this bed look like on the 12th" a
 * 1600px 0.7-quality JPEG is indistinguishable and ~8× cheaper to ship over a
 * single bar of LTE.
 */

const MAX_EDGE = 1600;
const QUALITY = 0.7;
const MAX_ATTEMPTS = 20;

export async function downscale(file: File | Blob): Promise<Blob> {
  if (typeof createImageBitmap !== "function") return file;
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, MAX_EDGE / Math.max(bmp.width, bmp.height));
    if (scale === 1 && file.size < 1_000_000) {
      bmp.close();
      return file;
    }
    const w = Math.round(bmp.width * scale);
    const h = Math.round(bmp.height * scale);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    const ctx = canvas.getContext("2d");
    if (!ctx) {
      bmp.close();
      return file;
    }
    ctx.drawImage(bmp, 0, 0, w, h);
    bmp.close();
    const out = await new Promise<Blob | null>((r) =>
      canvas.toBlob(r, "image/jpeg", QUALITY),
    );
    return out ?? file;
  } catch {
    return file; // never lose a photo to a resize failure
  }
}

export type QueuePhotoInput = {
  file: File | Blob;
  kind: "HARVEST" | "QUALITY" | "GROWTH" | "MATERIAL" | "OTHER";
  houseId?: string | null;
  lotId?: string | null;
  sessionClientUuid?: string | null;
  qualityClientUuid?: string | null;
  caption?: string | null;
};

export async function queuePhoto(input: QueuePhotoInput): Promise<string> {
  const clientUuid = newUuid();
  const blob = await downscale(input.file);
  await localDb().photos.put({
    clientUuid,
    blob,
    kind: input.kind,
    houseId: input.houseId ?? null,
    lotId: input.lotId ?? null,
    sessionClientUuid: input.sessionClientUuid ?? null,
    qualityClientUuid: input.qualityClientUuid ?? null,
    caption: input.caption ?? null,
    takenAt: new Date().toISOString(),
    createdAt: Date.now(),
    attempts: 0,
    nextAttemptAt: 0,
    status: "pending",
  });
  void flushPhotos();
  return clientUuid;
}

/**
 * A parked row is marked "failed" AND pushed to the end of time, exactly as the
 * op outbox does. That keeps both counts answerable from the `nextAttemptAt`
 * index alone — a cursor over index keys, never over the blobs themselves,
 * which matters because these counts are re-read on every sync tick.
 */
const NEVER = Number.MAX_SAFE_INTEGER;

/** Photos still waiting to go up. Excludes parked rows, which never will. */
export async function pendingPhotoCount(): Promise<number> {
  return localDb().photos.where("nextAttemptAt").below(NEVER).count();
}

/** Rows the server refused outright, kept on the device for recovery. */
export async function failedPhotoCount(): Promise<number> {
  return localDb().photos.where("nextAttemptAt").equals(NEVER).count();
}

let uploading = false;

/** Upload queued photos one at a time — parallel uploads swamp a weak uplink. */
export async function flushPhotos(): Promise<number> {
  if (uploading || !isOnline()) return 0;
  uploading = true;
  let sent = 0;

  try {
    const now = Date.now();
    // Selected through the nextAttemptAt index, so parked rows are never even
    // loaded — their blobs stay on disk and out of memory.
    const due = (
      await localDb().photos.where("nextAttemptAt").belowOrEqual(now).sortBy("createdAt")
    ).filter((p) => p.status !== "failed" && p.attempts < MAX_ATTEMPTS);

    for (const p of due) {
      const outcome = await uploadOne(p);
      if (outcome.result === "ok") {
        await localDb().photos.delete(p.clientUuid);
        sent++;
      } else if (outcome.result === "auth") {
        // Nothing is wrong with the photo: the cookie expired, or the worker is
        // behind a captive portal. Back off without spending the retry budget,
        // the same way the op outbox refuses to count a whole-batch failure.
        await localDb().photos.update(p.clientUuid, {
          lastError: outcome.error,
          nextAttemptAt: Date.now() + 60_000,
        });
      } else if (outcome.result === "rejected") {
        // The server will never accept this image (wrong type, too big). Park it
        // rather than delete it: the queue IS the only copy — the upload is what
        // failed, so there is no server-side original to fall back on — and these
        // are GAP traceability records. Same policy as the op outbox.
        await localDb().photos.update(p.clientUuid, {
          status: "failed",
          lastError: outcome.error,
          nextAttemptAt: NEVER,
        });
      } else {
        const attempts = p.attempts + 1;
        const spent = attempts >= MAX_ATTEMPTS;
        await localDb().photos.update(p.clientUuid, {
          attempts,
          lastError: outcome.error,
          // Exhausting the retry budget parks the row too — visible, not gone.
          ...(spent ? { status: "failed" as const } : {}),
          nextAttemptAt: spent
            ? NEVER
            : Date.now() + Math.min(10 * 60_000, 5000 * 2 ** Math.min(attempts, 7)),
        });
        if (!isOnline()) break; // connection died — stop burning attempts
      }
    }
  } finally {
    uploading = false;
  }
  return sent;
}

/**
 * The only statuses that mean "this image will never be accepted" are the two
 * the route actually raises for a bad payload: 413 too large, 415 unsupported
 * type. Everything else is retryable.
 *
 * 401 in particular used to be treated as permanent, which was exactly backwards
 * — an expired session cookie is the most routine 4xx a field handset sees, and
 * it made the app delete the photo it had just failed to upload.
 */
const PERMANENT_STATUSES = new Set([413, 415]);

/** Not the photo's fault, and not worth spending an attempt on. */
const AUTH_STATUSES = new Set([401, 403]);

type UploadOutcome = { result: "ok" | "auth" | "retry" | "rejected"; error?: string };

async function uploadOne(p: PhotoRow): Promise<UploadOutcome> {
  const fd = new FormData();
  fd.set("clientUuid", p.clientUuid);
  fd.set("kind", p.kind);
  fd.set("takenAt", p.takenAt);
  fd.set("file", p.blob, `${p.clientUuid}.jpg`);
  for (const [k, v] of [
    ["houseId", p.houseId],
    ["lotId", p.lotId],
    ["sessionClientUuid", p.sessionClientUuid],
    ["qualityClientUuid", p.qualityClientUuid],
    ["caption", p.caption],
  ] as const) {
    if (v) fd.set(k, v);
  }

  try {
    const res = await fetch("/api/photos", { method: "POST", body: fd });
    if (res.ok) return { result: "ok" };
    if (AUTH_STATUSES.has(res.status)) return { result: "auth", error: `HTTP ${res.status}` };
    if (PERMANENT_STATUSES.has(res.status)) {
      return { result: "rejected", error: `HTTP ${res.status}` };
    }
    return { result: "retry", error: `HTTP ${res.status}` };
  } catch {
    return { result: "retry", error: "network" };
  }
}
