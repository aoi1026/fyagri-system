import "server-only";
import { mkdir, writeFile, readFile, rm, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

/**
 * Photo storage behind a driver seam. Local disk in development; swap
 * STORAGE_DRIVER=gcs in production to put field photos in a Cloud Storage
 * bucket without touching any calling code.
 */

const DRIVER = process.env.STORAGE_DRIVER ?? "local";
const LOCAL_DIR = resolve(process.env.STORAGE_LOCAL_DIR ?? "./storage");

/** A single path segment: no separators, no dots-only traversal component. */
const SEGMENT = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * Keys are foldered by work date so a month's photos stay listable/prunable.
 *
 * Both segments are validated here rather than only at the call site. The uuid
 * is client-supplied, and traversal that stays *inside* the storage root is not
 * caught by `safeLocalPath`: `../2026-08-01/<victim-uuid>` resolves to a real
 * key under LOCAL_DIR, which would let one authenticated worker overwrite
 * another worker's photo blob — these are GAP traceability evidence.
 */
export function photoKey(dateKey: string, clientUuid: string, ext: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) throw new Error("invalid date key");
  if (!SEGMENT.test(clientUuid)) throw new Error("invalid client uuid");
  if (!SEGMENT.test(ext)) throw new Error("invalid extension");
  return `photos/${dateKey}/${clientUuid}.${ext}`;
}

function safeLocalPath(key: string): string {
  // Reject traversal before it reaches the filesystem — keys are partly
  // client-derived, so `../../etc` must never resolve outside LOCAL_DIR.
  const full = resolve(join(LOCAL_DIR, key));
  if (full !== LOCAL_DIR && !full.startsWith(LOCAL_DIR + "/")) {
    throw new Error("invalid storage key");
  }
  return full;
}

export async function putObject(key: string, data: Buffer, contentType: string): Promise<void> {
  if (DRIVER === "gcs") {
    // Production path — requires @google-cloud/storage and GCS_BUCKET.
    throw new Error("GCS driver not configured in this build");
  }
  const full = safeLocalPath(key);
  await mkdir(dirname(full), { recursive: true });
  await writeFile(full, data);
  await writeFile(`${full}.meta`, JSON.stringify({ contentType }), "utf8");
}

/** Best-effort removal, used to clean up a blob whose DB row never landed. */
export async function delObject(key: string): Promise<void> {
  if (DRIVER === "gcs") return;
  try {
    const full = safeLocalPath(key);
    await rm(full, { force: true });
    await rm(`${full}.meta`, { force: true });
  } catch {
    // Nothing to recover here — an orphan blob is inert.
  }
}

export async function getObject(
  key: string,
): Promise<{ data: Buffer; contentType: string } | null> {
  if (DRIVER === "gcs") throw new Error("GCS driver not configured in this build");
  const full = safeLocalPath(key);
  try {
    await stat(full);
  } catch {
    return null;
  }
  const data = await readFile(full);
  let contentType = "application/octet-stream";
  try {
    contentType = JSON.parse(await readFile(`${full}.meta`, "utf8")).contentType ?? contentType;
  } catch {
    // meta is best-effort
  }
  return { data, contentType };
}

const EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
};

export function extFor(contentType: string): string | null {
  return EXT[contentType] ?? null;
}

/**
 * The stored contentType came from a client-supplied `file.type`, so it is never
 * echoed back unchecked — a browser must not be told to render a field photo as
 * anything but one of the image types we accept.
 */
export function safeContentType(contentType: string | null | undefined): string {
  return contentType && contentType in EXT ? contentType : "application/octet-stream";
}
