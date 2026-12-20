/* Part of the service worker: keeps the design in use available offline. The web container fills in
   the two lines below when a design is switched on, which also makes installed apps update. */
const DESIGN_FILES = [];
const DESIGN_VERSION = "none";

const DESIGN_CACHE = `hireling-design-${DESIGN_VERSION}`;

self.addEventListener("install", (event) => {
  if (!DESIGN_FILES.length) return;
  const requests = DESIGN_FILES.map((file) => new Request(file, { cache: "no-cache" }));
  event.waitUntil(caches.open(DESIGN_CACHE).then((cache) => cache.addAll(requests)));
});

self.addEventListener("activate", (event) => {
  const old = (key) => key.startsWith("hireling-design-") && key !== DESIGN_CACHE;
  event.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter(old).map((key) => caches.delete(key)))));
});

self.addEventListener("fetch", (event) => {
  if (!DESIGN_FILES.includes(new URL(event.request.url).pathname)) return;
  const cached = caches.match(event.request, { cacheName: DESIGN_CACHE, ignoreSearch: true, ignoreVary: true });
  event.respondWith(cached.then((hit) => hit ?? fetch(event.request)));
});
