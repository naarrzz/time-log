// Lets the home screen app open with no internet. Firestore keeps the logs; this keeps the app's files.
// Bump CACHE when the Firebase SDK version in index.html changes.
const CACHE = "time-log-v3";
const FB = "https://www.gstatic.com/firebasejs/10.14.1/";
const LOCAL = ["./", "index.html", "favicon.png", "apple-touch-icon.png"];
const SDK = ["firebase-app-compat.js", "firebase-auth-compat.js", "firebase-firestore-compat.js"].map(f => FB + f);
const CDN_HOSTS = ["www.gstatic.com", "fonts.googleapis.com", "fonts.gstatic.com"];

self.addEventListener("install", e => {
  e.waitUntil(caches.open(CACHE).then(c => c.addAll(LOCAL.concat(SDK))).then(() => self.skipWaiting()));
});

self.addEventListener("activate", e => {
  e.waitUntil(
    caches.keys()
      .then(keys => Promise.all(keys.filter(k => k.startsWith("time-log-v") && k !== CACHE)   // leaves older versions' caches alone
.map(k => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// App files: open from the cache right away, then fetch the newest copy in the background for the next open.
// Only the app's own page falls back to index.html, so docs/ and versions/ still load their own files.
function cacheThenUpdate(req, e) {
  const net = fetch(req).then(res => {
    if (res.ok) { const copy = res.clone(); caches.open(CACHE).then(c => c.put(req, copy)); }
    return res;
  });
  e.waitUntil(net.catch(() => {}));
  const path = new URL(req.url).pathname;
  const root = req.mode === "navigate" && (path === "/" || path.endsWith("/index.html"));
  return caches.match(req, { ignoreSearch: true })
    .then(hit => hit || (root ? caches.match("index.html") : null))
    .then(hit => hit || net)
    .catch(() => root ? caches.match("index.html") : Response.error());
}

// SDK and fonts: versioned or rarely changing, so the cached copy is fine.
function cacheFirst(req) {
  // Skip opaque copies: a script tag with integrity needs a CORS response.
  return caches.match(req).then(hit => (hit && hit.type !== "opaque") ? hit : fetch(req).then(res => {
    const copy = res.clone();
    caches.open(CACHE).then(c => c.put(req, copy));
    return res;
  }));
}

self.addEventListener("fetch", e => {
  if (e.request.method !== "GET") return;
  const url = new URL(e.request.url);
  if (url.origin === self.location.origin) e.respondWith(cacheThenUpdate(e.request, e));
  else if (CDN_HOSTS.includes(url.hostname)) e.respondWith(cacheFirst(e.request));
  // Everything else (Firestore, Auth) goes straight to the network.
});
