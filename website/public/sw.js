/* Service Worker — strategi cache sesuai blueprint §2.2 */
const VERSION = "bp-v1";
const SHELL_CACHE = `${VERSION}-shell`;
const DATA_CACHE = `${VERSION}-data`;
const IMAGE_CACHE = `${VERSION}-images`;
const SHELL = ["/", "/katalog", "/offline", "/manifest.webmanifest", "/icons/icon-192.png", "/icons/icon-512.png"];
const MAX_IMAGE_AGE = 7 * 24 * 60 * 60 * 1000;
const DATA_TTL = 5 * 60 * 1000;

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(SHELL_CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => !k.startsWith(VERSION)).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

async function networkFirst(request, cacheName, ttl) {
  const cache = await caches.open(cacheName);
  try {
    const response = await fetch(request);
    if (response.ok) {
      const copy = response.clone();
      const headers = new Headers(copy.headers);
      headers.set("x-sw-cached-at", String(Date.now()));
      await cache.put(request, new Response(copy.body, { status: copy.status, statusText: copy.statusText, headers }));
    }
    return response;
  } catch {
    const cached = await cache.match(request);
    if (cached) {
      const at = Number(cached.headers.get("x-sw-cached-at") || 0);
      if (!ttl || Date.now() - at < ttl) return cached;
    }
    if (request.mode === "navigate") return (await cache.match("/offline")) || Response.error();
    return new Response(JSON.stringify({ error: "Offline", cached: false }), {
      status: 503, headers: { "Content-Type": "application/json" },
    });
  }
}

async function cacheFirst(request, cacheName, maxAge) {
  const cache = await caches.open(cacheName);
  const cached = await cache.match(request);
  if (cached) {
    const at = Number(cached.headers.get("x-sw-cached-at") || Date.now());
    if (!maxAge || Date.now() - at < maxAge) return cached;
  }
  try {
    const response = await fetch(request);
    if (response.ok) {
      const copy = response.clone();
      const headers = new Headers(copy.headers);
      headers.set("x-sw-cached-at", String(Date.now()));
      await cache.put(request, new Response(copy.body, { status: copy.status, statusText: copy.statusText, headers }));
    }
    return response;
  } catch {
    return cached || Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(networkFirst(request, SHELL_CACHE));
    return;
  }
  if (url.pathname.startsWith("/api/catalog")) {
    event.respondWith(networkFirst(request, DATA_CACHE, DATA_TTL));
    return;
  }
  if (url.pathname.startsWith("/api/")) return; // stok, POS, booking: network only

  if (url.pathname.startsWith("/icons/") || /\.(png|jpe?g|webp|svg|gif)$/i.test(url.pathname)) {
    event.respondWith(cacheFirst(request, IMAGE_CACHE, MAX_IMAGE_AGE));
    return;
  }
  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(cacheFirst(request, SHELL_CACHE));
    return;
  }
  event.respondWith(networkFirst(request, SHELL_CACHE));
});

/* Background Sync: kirim ulang outbox POS */
function openOutbox() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open("bp-outbox", 1);
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains("txns")) req.result.createObjectStore("txns", { keyPath: "clientTxnId" });
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function flushOutbox() {
  const db = await openOutbox();
  const items = await new Promise((resolve, reject) => {
    const req = db.transaction("txns", "readonly").objectStore("txns").getAll();
    req.onsuccess = () => resolve(req.result || []);
    req.onerror = () => reject(req.error);
  });
  for (const item of items) {
    try {
      const res = await fetch("/api/pos/transactions", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": item.clientTxnId },
        body: JSON.stringify(item.payload),
      });
      if (res.ok) {
        await new Promise((resolve, reject) => {
          const tx = db.transaction("txns", "readwrite");
          tx.objectStore("txns").delete(item.clientTxnId);
          tx.oncomplete = resolve;
          tx.onerror = () => reject(tx.error);
        });
        const clients = await self.clients.matchAll();
        clients.forEach((c) => c.postMessage({ type: "POS_SYNCED", clientTxnId: item.clientTxnId }));
      }
    } catch {
      break; // retry eksponensial akan dipicu browser
    }
  }
  db.close();
}

self.addEventListener("sync", (event) => {
  if (event.tag === "pos-sync") event.waitUntil(flushOutbox());
});

self.addEventListener("periodicsync", (event) => {
  if (event.tag === "pos-sync") event.waitUntil(flushOutbox());
});
