/* Hisabna service worker.
 *
 * Estrategias:
 *  - Navegaciones y payloads RSC (páginas): network-first con timeout; si falla, caché; si no hay, /offline.html.
 *  - /_next/static/* e iconos (inmutables, con hash): cache-first.
 *  - Resto de GET del mismo origen: stale-while-revalidate.
 *  - Todo lo que no sea GET, o sea de otro origen o /api/: no se toca (la cola de escrituras vive en la app).
 *
 * Subir VERSION invalida las cachés antiguas.
 */
const VERSION = "v1";
const SHELL_CACHE = `hisabna-shell-${VERSION}`;
const PAGES_CACHE = `hisabna-pages-${VERSION}`;
const ASSETS_CACHE = `hisabna-assets-${VERSION}`;
const KEEP = [SHELL_CACHE, PAGES_CACHE, ASSETS_CACHE];

const NETWORK_TIMEOUT_MS = 3500;

// Shell mínimo para arrancar offline por primera vez: páginas de cada locale + recursos estáticos.
const LOCALES = ["es", "fr", "ar"];
const SCREENS = ["accounts", "orders", "catalog"];
const PRECACHE = [
  "/offline.html",
  "/manifest.json",
  "/icons/icon-192.png",
  "/icons/icon-512.png",
  ...LOCALES.flatMap((l) => SCREENS.map((s) => `/${l}/${s}`)),
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      // allSettled: un recurso que falle no debe impedir instalar el SW.
      await Promise.allSettled(PRECACHE.map((url) => cache.add(url)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const names = await caches.keys();
      await Promise.all(names.filter((n) => !KEEP.includes(n)).map((n) => caches.delete(n)));
      await self.clients.claim();
    })(),
  );
});

function withTimeout(promise, ms) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error("timeout")), ms);
    promise.then(
      (v) => (clearTimeout(t), resolve(v)),
      (e) => (clearTimeout(t), reject(e)),
    );
  });
}

async function networkFirst(request, { fallbackToOffline }) {
  const cache = await caches.open(PAGES_CACHE);
  try {
    const response = await withTimeout(fetch(request), NETWORK_TIMEOUT_MS);
    // No cachear redirecciones ni errores: una redirección cacheada rompe navegaciones.
    if (response.ok && !response.redirected) cache.put(request, response.clone());
    return response;
  } catch {
    const cached =
      (await cache.match(request)) ||
      (await caches.match(request, { ignoreSearch: request.mode === "navigate" }));
    if (cached) return cached;
    if (fallbackToOffline) {
      const offline = await caches.match("/offline.html");
      if (offline) return offline;
    }
    return new Response("", { status: 504, statusText: "Offline" });
  }
}

async function cacheFirst(request) {
  const cached = await caches.match(request);
  if (cached) return cached;
  const response = await fetch(request);
  if (response.ok) {
    const cache = await caches.open(ASSETS_CACHE);
    cache.put(request, response.clone());
  }
  return response;
}

async function staleWhileRevalidate(request) {
  const cache = await caches.open(ASSETS_CACHE);
  const cached = await cache.match(request);
  const refresh = fetch(request)
    .then((response) => {
      if (response.ok) cache.put(request, response.clone());
      return response;
    })
    .catch(() => undefined);
  return cached || (await refresh) || new Response("", { status: 504, statusText: "Offline" });
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;

  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith("/api/") || url.pathname === "/sw.js") return;

  const isPage = request.mode === "navigate" || request.headers.get("RSC") === "1";
  if (isPage) {
    event.respondWith(networkFirst(request, { fallbackToOffline: request.mode === "navigate" }));
    return;
  }

  if (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/")) {
    event.respondWith(cacheFirst(request));
    return;
  }

  event.respondWith(staleWhileRevalidate(request));
});
