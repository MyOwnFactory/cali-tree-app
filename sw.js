const FILES = ["assets/index-BidT8gbC.js","assets/index-DL4fO1uK.css","icons/icon-180.png","icons/icon-192.png","icons/icon-512.png","index.html","manifest.webmanifest"];
const VERSION = "abbc82e66e72b01b";
// Service worker. The build puts `const FILES` (every file of the build) and `const VERSION` in front of this
// (offlinePlugin in vite.config.mts).
//
// All pages come from the cache of one version. A new version is downloaded in the background and takes over once no
// window of the app is open any more: there is deliberately no skipWaiting(), so nothing changes during a workout.

const SCOPE = self.registration.scope;
// The origin may be shared with other apps (GitHub Pages), so caches are named after the scope.
const PREFIX = `offline ${SCOPE} `;
const CACHE = PREFIX + VERSION;
const url = (path) => new URL(path, SCOPE).href;
const INDEX = url("index.html");
const VERSION_URL = url("version");
const KNOWN = new Set(FILES.map(url));

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        [...KNOWN, VERSION_URL].map(async (file) => {
          // Files under assets/ are named after their content: what an older version has is still right.
          const old = file.startsWith(url("assets/")) ? await caches.match(file) : undefined;
          if (old) return cache.put(file, old);
          const response = await fetch(file, { cache: "no-cache" });
          if (!response.ok) throw new Error(`offline: ${response.status}`);
          return cache.put(file, response);
        }),
      );
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith(PREFIX) && name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  );
});

async function cached(file) {
  const cache = await caches.open(CACHE);
  return (await cache.match(file)) ?? fetch(file);
}

/** The version, with the feature flags: from the network, and from the cache when that fails or takes too long. */
async function version() {
  const cache = await caches.open(CACHE);
  const fresh = fetch(VERSION_URL, { cache: "no-store" }).then(async (response) => {
    if (!response.ok) throw new Error(`version: ${response.status}`);
    await cache.put(VERSION_URL, response.clone());
    return response;
  });
  const slow = new Promise((resolve) => setTimeout(resolve, 2500));
  try {
    return (await Promise.race([fresh, slow])) ?? (await cache.match(VERSION_URL)) ?? (await fresh);
  } catch {
    return (await cache.match(VERSION_URL)) ?? Response.error();
  }
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  if (request.method !== "GET" || !request.url.startsWith(SCOPE)) return;
  const file = request.url.replace(/[?#].*$/, "");
  if (file === VERSION_URL) event.respondWith(version());
  else if (KNOWN.has(file) && file !== INDEX) event.respondWith(cached(file));
  else if (request.mode === "navigate" && file !== url("health") && file !== url("ready"))
    event.respondWith(cached(INDEX));
});
