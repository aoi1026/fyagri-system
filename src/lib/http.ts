import "server-only";
import { createHash } from "node:crypto";

/**
 * Response helpers for route handlers.
 *
 * Next compresses rendered pages but NOT Route Handler responses, and the worker
 * PWA's largest single download by far is a route handler: /api/ref/bootstrap
 * ships ~130 KB of master data that gzips to ~18 KB (7.2x). On rural LTE that is
 * two to three seconds of blank app on every cold start, on every phone, every
 * shift — the biggest single payload win available anywhere in this system.
 *
 * Compressing here rather than only at the proxy means the win exists wherever
 * this app is deployed, including the bare `next start` on :3200 that the farm
 * office actually runs. A reverse proxy in front will not double-compress: nginx
 * and friends skip responses that already carry a Content-Encoding.
 */

/** Below this, the gzip header costs more than the compression saves. */
const MIN_COMPRESS_BYTES = 1024;

function acceptsGzip(req: Request): boolean {
  return /(^|,)\s*gzip\s*(;|,|$)/i.test(req.headers.get("accept-encoding") ?? "");
}

/** Weak validator over the exact bytes we would have sent. */
export function weakEtag(body: string): string {
  return `W/"${createHash("sha1").update(body).digest("base64url")}"`;
}

function ifNoneMatch(req: Request, etag: string): boolean {
  const header = req.headers.get("if-none-match");
  if (!header) return false;
  // A cache may send several, and may have dropped the W/ prefix.
  const norm = (s: string) => s.trim().replace(/^W\//, "");
  return header.split(",").some((c) => norm(c) === norm(etag));
}

export type SendOptions = {
  contentType: string;
  status?: number;
  /** Extra response headers. `vary` is merged with `accept-encoding`. */
  headers?: Record<string, string>;
  /** Emit an ETag and answer a matching If-None-Match with 304. */
  etag?: boolean;
};

/**
 * Send a text body, gzipped when the client accepts it and the body is big
 * enough to be worth it, with optional conditional-request handling.
 */
export function sendText(req: Request, body: string, opts: SendOptions): Response {
  const headers = new Headers(opts.headers ?? {});
  headers.set("content-type", opts.contentType);

  const vary = ["accept-encoding", ...(headers.get("vary")?.split(",").map((s) => s.trim()) ?? [])]
    .filter(Boolean)
    .filter((v, i, a) => a.indexOf(v) === i)
    .join(", ");
  headers.set("vary", vary);

  if (opts.etag) {
    const tag = weakEtag(body);
    headers.set("etag", tag);
    if (ifNoneMatch(req, tag)) {
      return new Response(null, { status: 304, headers });
    }
  }

  const bytes = new TextEncoder().encode(body);
  if (!acceptsGzip(req) || bytes.byteLength < MIN_COMPRESS_BYTES) {
    return new Response(bytes, { status: opts.status ?? 200, headers });
  }

  headers.set("content-encoding", "gzip");
  // Streamed rather than buffered, so a large CSV export is never resident twice.
  const gz = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(gz, { status: opts.status ?? 200, headers });
}

/** `sendText` for JSON, which is where nearly all of the payload lives. */
export function sendJson(req: Request, data: unknown, opts: Omit<SendOptions, "contentType"> = {}): Response {
  return sendText(req, JSON.stringify(data), {
    ...opts,
    contentType: "application/json; charset=utf-8",
  });
}
