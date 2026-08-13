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
  });
  void flushPhotos();
  return clientUuid;
}

export async function pendingPhotoCount(): Promise<number> {
  return localDb().photos.count();
}

let uploading = false;

/** Upload queued photos one at a time — parallel uploads swamp a weak uplink. */
export async function flushPhotos(): Promise<number> {
  if (uploading || !isOnline()) return 0;
  uploading = true;
  let sent = 0;

  try {
    const now = Date.now();
    const due = (await localDb().photos.orderBy("createdAt").toArray()).filter(
      (p) => p.nextAttemptAt <= now && p.attempts < MAX_ATTEMPTS,
    );

    for (const p of due) {
      const ok = await uploadOne(p);
      if (ok) {
        await localDb().photos.delete(p.clientUuid);
        sent++;
      } else {
        const attempts = p.attempts + 1;
        await localDb().photos.update(p.clientUuid, {
          attempts,
          nextAttemptAt: Date.now() + Math.min(10 * 60_000, 5000 * 2 ** Math.min(attempts, 7)),
        });
        if (!isOnline()) break; // connection died — stop burning attempts
      }
    }
  } finally {
    uploading = false;
  }
  return sent;
}

async function uploadOne(p: PhotoRow): Promise<boolean> {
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
    // 4xx other than 429 means this photo will never be accepted; stop retrying
    // it by reporting success so it leaves the queue rather than blocking others.
    if (res.status >= 400 && res.status < 500 && res.status !== 429) return true;
    return res.ok;
  } catch {
    return false;
  }
}
