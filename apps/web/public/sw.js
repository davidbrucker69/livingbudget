// Living Budget service worker. Kept small on purpose:
// - Pages always come from the network, and are never stored on the device (they hold
//   budget figures). When the network is down, the offline page shows instead.
// - Built files under /_next/static/ have content hashes, so they are stored after first use.
// - Nothing else is touched: the API, form posts and other sites pass straight through.
const VERSION = "lb-v1";
const OFFLINE = "/offline";
const PRECACHE = [OFFLINE, "/icon.svg", "/icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(VERSION).then((c) => c.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== VERSION).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (req.mode === "navigate") {
    event.respondWith(fetch(req).catch(() => caches.match(OFFLINE).then((r) => r || new Response("You are offline.", { status: 503, headers: { "Content-Type": "text/plain" } }))));
    return;
  }

  if (url.pathname.startsWith("/_next/static/")) {
    event.respondWith(
      caches.open(VERSION).then((cache) =>
        cache.match(req).then(
          (hit) =>
            hit ||
            fetch(req).then((res) => {
              if (res.ok) cache.put(req, res.clone());
              return res;
            }),
        ),
      ),
    );
  }
});
