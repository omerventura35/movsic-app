// Movsic service worker: the website keeps working on a weak or missing connection.
// App files: served from cache, refreshed in the background (stale-while-revalidate).
// version.json and the APK always come from the network. Other sites are never touched.
const BUILD = '1.4-20261216180020';
const CACHE = 'movsic-' + BUILD;
const SHELL = [
  "./",
  "./css/app.css",
  "./css/fonts.css",
  "./css/tailwind.css",
  "./fonts/heebo-hebrew-400-normal.woff2",
  "./fonts/heebo-hebrew-500-normal.woff2",
  "./fonts/heebo-hebrew-600-normal.woff2",
  "./fonts/heebo-hebrew-700-normal.woff2",
  "./fonts/heebo-hebrew-800-normal.woff2",
  "./fonts/heebo-latin-400-normal.woff2",
  "./fonts/heebo-latin-500-normal.woff2",
  "./fonts/heebo-latin-600-normal.woff2",
  "./fonts/heebo-latin-700-normal.woff2",
  "./fonts/heebo-latin-800-normal.woff2",
  "./fonts/inter-latin-400-normal.woff2",
  "./fonts/inter-latin-500-normal.woff2",
  "./fonts/inter-latin-600-normal.woff2",
  "./fonts/inter-latin-700-normal.woff2",
  "./fonts/inter-latin-800-normal.woff2",
  "./icons/apple-touch-icon.png",
  "./icons/favicon.svg",
  "./icons/icon-192.png",
  "./icons/icon-512.png",
  "./icons/maskable-512.png",
  "./index.html",
  "./js/ai.js",
  "./js/core.js",
  "./js/data.js",
  "./js/group-night.js",
  "./js/i18n.js",
  "./js/invite.js",
  "./js/main.js",
  "./js/modals.js",
  "./js/movie-details.js",
  "./js/my-movies.js",
  "./js/playlist-clash.js",
  "./js/recap.js",
  "./js/recommendations.js",
  "./js/spotify.js",
  "./js/tab-movies.js",
  "./js/tab-music.js",
  "./js/tab-picker.js",
  "./js/tab-ranker.js",
  "./js/updates.js",
  "./manifest.webmanifest",
  "./vendor/lucide.min.js",
  "./vendor/peerjs.min.js",
  "./vendor/qrcode.js"
];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k.startsWith('movsic-') && k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.endsWith('/version.json') || url.pathname.endsWith('.apk')) return;
  const isPage = req.mode === 'navigate';
  event.respondWith(
    caches.open(CACHE).then(async (cache) => {
      // Invite links (?room=…) are all the same page
      const cached = await cache.match(isPage ? './' : req, { ignoreSearch: isPage });
      const fresh = fetch(req).then((res) => {
        if (res && res.ok && res.type === 'basic') cache.put(isPage ? './' : req, res.clone());
        return res;
      }).catch(() => cached);
      return cached || fresh;
    })
  );
});
