/* Hisabna service worker.
 *
 * Estrategias:
 *  - Navegaciones y payloads RSC (páginas): network-first con timeout; si falla, caché; si no hay, /offline.html.
 *  - /_next/static/* e iconos (inmutables, con hash): cache-first.
 *  - Resto de GET del mismo origen: stale-while-revalidate.
 *  - Todo lo que no sea GET, de otro origen (Supabase) o /api|auth|rest|storage/: no se toca (la cola de escrituras vive en la app).
 *
 * Subir VERSION invalida las cachés antiguas.
 */
const VERSION = "v4";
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
  "/favicon.svg",
  ...LOCALES.flatMap((l) => SCREENS.map((s) => `/${l}/${s}`)),
];

// Descubre los /_next/static/* que referencian las páginas precacheadas (JS, CSS, fuentes) y los guarda:
// así la primera apertura offline funciona aunque el usuario no haya visitado cada pantalla.
async function precacheStaticAssets(shell) {
  const assets = await caches.open(ASSETS_CACHE);
  const urls = new Set();
  for (const req of await shell.keys()) {
    const res = await shell.match(req);
    if (!res || !(res.headers.get("content-type") || "").includes("text/html")) continue;
    const html = await res.clone().text();
    for (const m of html.matchAll(/\/_next\/static\/[^"'\s\\)]+/g)) urls.add(m[0]);
  }
  await Promise.allSettled([...urls].map((u) => assets.add(u)));
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(SHELL_CACHE);
      // allSettled: un recurso que falle no debe impedir instalar el SW.
      await Promise.allSettled(PRECACHE.map((url) => cache.add(url)));
      await precacheStaticAssets(cache);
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
  // Nunca cachear API ni Supabase (también si se sirviera por proxy del mismo origen): sesiones y cola de sync.
  if (/^\/(api|auth|rest|storage|realtime|functions)\//.test(url.pathname) || url.pathname === "/sw.js") return;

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
