// Minimal PWA shell service worker for DevMoter HOME launcher.
// Cache only known launcher assets, never the configured shortcuts payload.
const CACHE_PREFIX = "devmoter-home-standalone-shell-";
const CACHE_NAME = CACHE_PREFIX + "v1";
const SHELL_ASSETS = [
  "/",
  "/index.html",
  "/app.js",
  "/search.mjs",
  "/style.css",
  "/manifest.webmanifest",
  "/icon.svg",
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches
      .open(CACHE_NAME)
      .then((cache) => cache.addAll(SHELL_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k)))
      )
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  if (!SHELL_ASSETS.includes(url.pathname)) return;

  // Network-first for shell assets so launcher updates apply immediately.
  event.respondWith(
    fetch(request)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(url.pathname, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() =>
        caches
          .match(url.pathname)
          .then((hit) => hit || (request.mode === "navigate" ? caches.match("/") : undefined))
      )
  );
});
