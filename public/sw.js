/*
 * Admission Architect service worker (SRD 5.6, NOTIF-02).
 *
 * What it caches: only the offline page, icons, fonts and Next.js's hashed
 * static files. Pages and API answers are never cached, because they can
 * hold personal data (SRD 5.6: personal data is no-store). When there's no
 * connection, a page visit shows the offline page instead.
 */
const VERSION = "aa-sw-v2"; // v2: icons now use the Admission Architect emblem.
const STATIC_CACHE = `${VERSION}-static`;
const PRECACHE = ["/offline", "/icons/icon.svg", "/icons/maskable-icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((key) => !key.startsWith(VERSION)).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  );
});

const isStaticAsset = (url) => url.origin === self.location.origin && (url.pathname.startsWith("/_next/static/") || url.pathname.startsWith("/icons/") || url.pathname.startsWith("/fonts/"));

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  // Hashed static files never change: cache first.
  if (isStaticAsset(url)) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(STATIC_CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
    return;
  }

  // Page visits: always the network; the offline page only when it fails.
  if (request.mode === "navigate") {
    event.respondWith(fetch(request).catch(() => caches.match("/offline").then((page) => page || Response.error())));
  }
});

// NOTIF-02: show a push; the payload is { title, body, href }.
self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = {};
  }
  const title = typeof data.title === "string" ? data.title.slice(0, 100) : "Admission Architect";
  const body = typeof data.body === "string" ? data.body.slice(0, 300) : "";
  const href = typeof data.href === "string" && data.href.startsWith("/") ? data.href : "/notifications";
  event.waitUntil(self.registration.showNotification(title, { body, icon: "/icons/icon.svg", badge: "/icons/icon.svg", data: { href } }));
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const href = event.notification.data && typeof event.notification.data.href === "string" ? event.notification.data.href : "/notifications";
  const target = new URL(href, self.location.origin);
  if (target.origin !== self.location.origin) return;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windows) => {
      const open = windows.find((client) => new URL(client.url).origin === self.location.origin);
      if (open) return open.navigate(target.href).then((client) => client && client.focus());
      return self.clients.openWindow(target.href);
    }),
  );
});
