const CACHE_PREFIX = "365-reasons-";
const CACHE_NAME = "365-reasons-v10";
const APP_SHELL = [
  "./",
  "./index.html",
  "./styles.css?v=10",
  "./app.js?v=10",
  "./manifest.json",
  "./data/messages.json?v=10",
  "./assets/CouplePhoto.jpeg",
  "./icons/icon.svg",
  "./icons/apple-touch-icon.png"
];

function expectedContentType(path) {
  if (path.includes(".css")) return "css";
  if (path.includes(".js")) return "javascript";
  if (path.includes(".json")) return "json";
  return null;
}

self.addEventListener("install", (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE_NAME);
    try {
      const base = self.registration.scope;
      await Promise.all(APP_SHELL.map(async (path) => {
        const url = new URL(path, base);
        const response = await fetch(url.href, { cache: "reload" });
        if (!response.ok) throw new Error("Неуспешно кеширане на " + url.href + ": HTTP " + response.status);

        const expectedType = expectedContentType(path);
        const actualType = (response.headers.get("content-type") || "").toLowerCase();
        if (expectedType && !actualType.includes(expectedType)) {
          throw new Error("Невалиден Content-Type за " + url.href + ": " + actualType);
        }
        await cache.put(new Request(url.href), response);
      }));

      // Activate this release immediately only after every versioned asset is cached.
      await self.skipWaiting();
    } catch (error) {
      // Do not leave a partial shell that could later serve a mismatched release.
      await caches.delete(CACHE_NAME);
      throw error;
    }
  })());
});

self.addEventListener("activate", (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys
      .filter((key) => key.startsWith(CACHE_PREFIX) && key !== CACHE_NAME)
      .map((key) => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const requestUrl = new URL(event.request.url);
  if (requestUrl.origin !== self.location.origin) return;

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const isAppShell = event.request.mode === "navigate" || /\.(?:css|js|json)$/.test(requestUrl.pathname);

    if (isAppShell) {
      // Online requests always use the server's current response first. Offline fallback
      // can only match the exact URL (including its release query string) in v10's cache.
      try {
        const response = await fetch(event.request, { cache: "no-store" });
        if (response.ok) await cache.put(event.request, response.clone());
        return response;
      } catch (error) {
        const cached = await cache.match(event.request);
        if (cached) return cached;
        throw error;
      }
    }

    const cached = await cache.match(event.request);
    if (cached) return cached;
    const response = await fetch(event.request);
    if (response.ok) await cache.put(event.request, response.clone());
    return response;
  })());
});
