/* My Income — service worker.
   Caches the app shell so it opens without a network. It never caches API responses:
   the numbers always come from the server, so an old total is never shown as current. */
var VERSION = 'my-income-2.10.24';
var BUILD = '2.10.24';
var SHELL = [
  './',
  './index.html',
  './styles.css?v=' + BUILD,
  './config.js?v=' + BUILD,
  './core.js?v=' + BUILD,
  './ui.js?v=' + BUILD,
  './db.js?v=' + BUILD,
  './db-fb.js?v=' + BUILD,
  './offline.js?v=' + BUILD,
  './views.js?v=' + BUILD,
  './views2.js?v=' + BUILD,
  './views3.js?v=' + BUILD,
  './app.js?v=' + BUILD,
  './vendor/supabase.js',
  './vendor/fonts/cairo.css',
  './vendor/fonts/cairo-arabic-400.woff2',
  './vendor/fonts/cairo-arabic-700.woff2',
  './vendor/fonts/cairo-arabic-900.woff2',
  './vendor/fonts/cairo-latin-400.woff2',
  './vendor/fonts/cairo-latin-700.woff2',
  './vendor/fonts/cairo-latin-900.woff2',
  './manifest.webmanifest',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-maskable-512.png',
  './icons/apple-touch-icon.png',
  './icons/favicon-32.png'
];

self.addEventListener('install', function (e) {
  e.waitUntil(caches.open(VERSION).then(function (c) {
    return c.addAll(SHELL).catch(function () {});
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== VERSION; })
      .map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (e) {
  var req = e.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin !== self.location.origin) return;   /* Supabase and fonts stay live */
  /* the build check must always reach the network, never the cache */
  if (url.pathname.slice(-12) === '/version.json') return;

  if (req.mode === 'navigate') {
    e.respondWith(fetch(req).then(function (res) {
      var copy = res.clone();
      caches.open(VERSION).then(function (c) { c.put('./index.html', copy); });
      return res;
    }).catch(function () {
      return caches.match('./index.html').then(function (r) { return r || caches.match('./'); });
    }));
    return;
  }

  e.respondWith(caches.match(req).then(function (cached) {
    if (cached) return cached;
    return fetch(req).then(function (res) {
      if (res && res.status === 200 && res.type === 'basic') {
        var copy = res.clone();
        caches.open(VERSION).then(function (c) { c.put(req, copy); });
      }
      return res;
    }).catch(function () { return cached; });
  }));
});
