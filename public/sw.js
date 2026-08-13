/* FY agri PWA service worker.
 *
 * Strategy is deliberately conservative:
 *   - App shell / static assets: cache-first, so the app opens instantly and
 *     works with no signal at all.
 *   - Navigations: network-first with a cached shell fallback, so workers never
 *     see the browser's offline dinosaur.
 *   - API calls: never cached. Writes go through the IndexedDB outbox, which is
 *     a far better offline story than a stale cached response, and a cached
 *     harvest total would be actively misleading.
 */

const VERSION = "v1";
const SHELL_CACHE = `fyagri-shell-${VERSION}`;
const ASSET_CACHE = `fyagri-assets-${VERSION}`;

const SHELL_URLS = ["/m", "/offline", "/manifest.json"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(SHELL_CACHE)
      .then((c) => c.addAll(SHELL_URLS).catch(() => undefined))
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(
          keys
            .filter((k) => k !== SHELL_CACHE && k !== ASSET_CACHE)
            .map((k) => caches.delete(k)),
        ),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;

  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/")) return; // outbox owns offline writes

  if (req.mode === "navigate") {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(SHELL_CACHE).then((c) => c.put(req, copy));
          return res;
        })
        .catch(async () =>
          (await caches.match(req)) ??
          (await caches.match("/m")) ??
          (await caches.match("/offline")) ??
          new Response("オフラインです", {
            status: 503,
            headers: { "content-type": "text/plain; charset=utf-8" },
          }),
        ),
    );
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || /\.(css|js|woff2?|png|svg|ico)$/.test(url.pathname)) {
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ??
          fetch(req).then((res) => {
            const copy = res.clone();
            caches.open(ASSET_CACHE).then((c) => c.put(req, copy));
            return res;
          }),
      ),
    );
  }
});

/* Background Sync: when the OS notices connectivity is back, wake any open
 * client so its outbox flushes even if the worker never reopened the app. */
self.addEventListener("sync", (event) => {
  if (event.tag === "fyagri-outbox") {
    event.waitUntil(
      self.clients.matchAll({ includeUncontrolled: true }).then((clients) => {
        clients.forEach((c) => c.postMessage({ type: "FLUSH_OUTBOX" }));
      }),
    );
  }
});
