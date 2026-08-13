import "server-only";
import { mkdir, writeFile, readFile, stat } from "node:fs/promises";
import { dirname, join, resolve } from "node:path";

/**
 * Photo storage behind a driver seam. Local disk in development; swap
 * STORAGE_DRIVER=gcs in production to put field photos in a Cloud Storage
 * bucket without touching any calling code.
 */

const DRIVER = process.env.STORAGE_DRIVER ?? "local";
const LOCAL_DIR = resolve(process.env.STORAGE_LOCAL_DIR ?? "./storage");

/** Keys are foldered by work date so a month's photos stay listable/prunable. */
export function photoKey(dateKey: string, clientUuid: string, ext: string): string {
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
