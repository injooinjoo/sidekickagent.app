// The site's service worker (#8590): makes the site installable and keeps the static shell for offline use.
//
// What it keeps: the HTML, CSS, JS, JSON and images of this origin's pages, fetched without a query string.
// What it never keeps: anything from another origin (the API is api.crws.ai / api.sidekickagent.app),
// any /api/ path, the sign-in and account pages, invite and shared pages, any address with a query
// string (tokens travel there), any request that carries Authorization, and any response marked
// private or no-store. Nothing user-specific is stored.
//
// Freshness: every request goes to the network first and the cache is only the offline copy, so a new
// deploy shows on the next launch. /pwa.js registers /sw.js?v=<deployed source sha>, so each deploy
// installs a new worker with its own cache name; the old caches are deleted when it activates.
'use strict';

const VERSION = new URL(self.location.href).searchParams.get('v') || 'dev';
const PREFIX = 'crws-shell-';
const CACHE = PREFIX + VERSION.replace(/[^0-9A-Za-z_-]/g, '').slice(0, 40);
const OFFLINE = '/offline.html';
const PRECACHE = [OFFLINE, '/styles.css', '/manifest.json', '/assets/favicon.svg', '/assets/favicon.png',
  '/assets/icon-512.png', '/assets/crws-wordmark.svg', '/assets/crws-wordmark-dark.svg'];
// Paths whose pages or answers belong to a person, a sign-in or a link token.
const PRIVATE = ['/api/', '/auth/', '/login/', '/account/', '/delete-account/', '/i/', '/invite/', '/shared/',
  '/publish-manifest.json', '/sw.js'];
const STATIC = /\.(?:html|css|js|json|svg|png|ico|webp|jpg|woff2)$/;

function keepable(request, url) {
  if (request.method !== 'GET' || url.origin !== self.location.origin || url.search) return false;
  if (request.headers.has('authorization')) return false;
  if (PRIVATE.some((prefix) => url.pathname === prefix.replace(/\/$/, '') || url.pathname.startsWith(prefix))) return false;
  return url.pathname.endsWith('/') || STATIC.test(url.pathname);
}

function storable(response) {
  if (!response || !response.ok || response.redirected || response.type !== 'basic') return false;
  return !/no-store|private/i.test(response.headers.get('cache-control') || '');
}

// A worker replaced by a newer deploy may still be finishing a page's requests; it must not bring back the cache the
// new worker just deleted. Its cache exists from install on, so a missing cache means it was replaced.
function keep(path, response) {
  caches.has(CACHE).then((has) => (has ? caches.open(CACHE).then((cache) => cache.put(path, response)) : undefined))
    .catch(() => {});
}

async function networkFirst(request, url, fallback) {
  try {
    const response = await fetch(request);
    if (keepable(request, url) && storable(response)) keep(url.pathname, response.clone());
    return response;
  } catch (error) {
    const kept = keepable(request, url) ? await caches.match(url.pathname, { cacheName: CACHE }) : undefined;
    if (kept) return kept;
    if (fallback) {
      const page = await caches.match(OFFLINE, { cacheName: CACHE });
      if (page) return page;
    }
    throw error;
  }
}

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(PRECACHE)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(caches.keys()
    .then((names) => Promise.all(names.filter((name) => name.startsWith(PREFIX) && name !== CACHE).map((name) => caches.delete(name))))
    .then(() => self.clients.claim()));
});

self.addEventListener('fetch', (event) => {
  const request = event.request;
  const url = new URL(request.url);
  if (request.method !== 'GET' || url.origin !== self.location.origin) return;
  if (request.mode === 'navigate') {
    event.respondWith(networkFirst(request, url, true));
  } else if (keepable(request, url)) {
    event.respondWith(networkFirst(request, url, false));
  }
});
