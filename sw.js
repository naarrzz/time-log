// Lets the home screen app open with no internet. Firestore keeps the logs; this keeps the app's files.
// Bump CACHE when the Firebase SDK version in index.html changes.
const CACHE = "time-log-v3";
const FB = "https://www.gstatic.com/firebasejs/10.14.1/";
const LOCAL = ["./", "favicon.png", "apple-touch-icon.png"];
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
      .then(dropAddressed)
      .then(() => self.clients.claim())
  );
});

const HOME = new URL("./", self.location).pathname;
const isHome = path => path === HOME || path === HOME + "index.html";

// One saved copy per file, whatever comes after the "?" in its address. A share link (?share=...) used to save a copy of its
// own, and the app kept opening that one, so it never got a new version again.
const keyOf = url => url.origin + (isHome(url.pathname) ? HOME : url.pathname);

// Those copies, on browsers that already have them.
function dropAddressed() {
  return caches.open(CACHE).then(c => c.keys().then(reqs => Promise.all(reqs
    .filter(r => { const u = new URL(r.url); return u.origin === self.location.origin && u.search; })
    .map(r => c.delete(r)))));
}

// App files: open from the cache right away, then fetch the newest copy in the background for the next open.
function cacheThenUpdate(req, e) {
  const key = keyOf(new URL(req.url));
  const net = fetch(req);
  const saved = net.then(res => {
    if (!res.ok) return;
    const copy = res.clone();
    return caches.open(CACHE).then(c => c.put(key, copy));
  });
  e.waitUntil(saved.catch(() => {}));   // until it's saved, not just until it answers
  return caches.open(CACHE)
    .then(c => c.match(key))
    .then(hit => hit || net)
    .catch(() => Response.error());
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
