const CACHE_NAME = "kinesign-studio-v3";

const IS_DEV_HOST =
  self.location.hostname.startsWith("ais-dev-") ||
  self.location.hostname === "localhost" ||
  self.location.hostname === "127.0.0.1";

const PRECACHE_URLS = ["/", "/favicon.svg", "/vendor/phonemizer.js"];

const CACHEABLE_ORIGINS = new Set([
  "esm.sh",
  "cdn.jsdelivr.net",
  "raw.githubusercontent.com",
  "threejs.org",
  "storage.googleapis.com",
  "huggingface.co",
  "fonts.googleapis.com",
  "fonts.gstatic.com",
]);

const STATIC_PATH_PREFIXES = ["/assets/", "/vendor/", "/ml/", "/models/"];

const STATIC_EXT_RE =
  /\.(?:js|mjs|css|wasm|onnx|glb|gltf|bin|json|task|svg|png|jpe?g|webp|woff2?|ttf|ico)(?:\?|$)/i;

const DEV_IGNORE_RE =
  /(?:\/@vite|\/@fs|\/@id|\/@react-refresh|\/@tanstack-start|\/src\/|\/node_modules\/|__vite_ping|[?&](?:import|t|direct|tsr-split|v)=?)/i;

function isAllowedCrossOrigin(url) {
  if (CACHEABLE_ORIGINS.has(url.hostname)) return true;
  if (url.hostname.endsWith(".huggingface.co")) return true;
  if (url.hostname.endsWith(".hf.co")) return true;
  return false;
}

function shouldCacheAsset(url) {
  if (url.origin === self.location.origin) {
    if (STATIC_PATH_PREFIXES.some((p) => url.pathname.startsWith(p))) {
      return true;
    }
    return STATIC_EXT_RE.test(url.pathname);
  }
  return isAllowedCrossOrigin(url);
}

self.addEventListener("install", (event) => {
  if (IS_DEV_HOST) {
    event.waitUntil(self.skipWaiting());
    return;
  }
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      await Promise.allSettled(
        PRECACHE_URLS.map(async (url) => {
          try {
            const res = await fetch(url, { cache: "no-cache" });
            if (res.ok) await cache.put(url, res);
          } catch {
            // Skip missing optional assets during install
          }
        }),
      );
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(
        keys.filter((key) => IS_DEV_HOST || key !== CACHE_NAME).map((key) => caches.delete(key)),
      );
      if (IS_DEV_HOST) {
        await self.registration.unregister().catch(() => {});
      }
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("fetch", (event) => {
  if (IS_DEV_HOST) return;
  const { request } = event;
  if (request.method !== "GET") return;

  let url;
  try {
    url = new URL(request.url);
  } catch {
    return;
  }

  if (url.protocol !== "http:" && url.protocol !== "https:") return;
  if (url.origin === self.location.origin && DEV_IGNORE_RE.test(url.pathname + url.search)) {
    return;
  }

  const accept = request.headers.get("accept") || "";
  const isNavigation =
    request.mode === "navigate" ||
    (url.origin === self.location.origin && accept.includes("text/html"));

  if (isNavigation) {
    event.respondWith(
      (async () => {
        const cache = await caches.open(CACHE_NAME);
        try {
          const networkResponse = await fetch(request);
          if (networkResponse && networkResponse.ok) {
            cache.put(request, networkResponse.clone());
          }
          return networkResponse;
        } catch {
          const cached = (await cache.match(request)) || (await cache.match("/"));
          return (
            cached ||
            new Response("Offline — cached app shell unavailable.", {
              status: 503,
              headers: { "Content-Type": "text/plain; charset=utf-8" },
            })
          );
        }
      })(),
    );
    return;
  }

  if (!shouldCacheAsset(url)) return;

  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      const cached = await cache.match(request);
      if (cached) return cached;

      try {
        const networkResponse = await fetch(request);
        if (
          networkResponse &&
          (networkResponse.status === 200 || networkResponse.type === "opaque")
        ) {
          cache.put(request, networkResponse.clone());
        }
        return networkResponse;
      } catch {
        return new Response("", {
          status: 503,
          statusText: "Offline",
        });
      }
    })(),
  );
});
