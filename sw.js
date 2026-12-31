const CACHE_NAME = 'theansea-pwa-v21';
const APP_SHELL = [
  './',
  './index.html',
  './styles.css',
  './app.js',
  './db.js',
  './crypto.js',
  './cloud-config.js',
  './qrcode.js',
  './manifest.json',
  './icons/icon.svg',
  './icons/icon-192.png',
  './icons/icon-512.png'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL))
  );
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== CACHE_NAME)
          .map((key) => caches.delete(key))
      )
    )
  );
  self.clients.claim();
});

function fetchWithTimeout(request, ms = 1800) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms);
    fetch(request, { cache: 'no-cache' })
      .then((res) => {
        clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        clearTimeout(timer);
        reject(err);
      });
  });
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const url = new URL(request.url);
  if (
    url.origin !== self.location.origin ||
    url.pathname.startsWith('/api/') ||
    url.pathname.includes('/vault/') ||
    url.pathname === '/theansea-ca.crt' ||
    url.pathname === '/theansea.mobileconfig'
  ) {
    return;
  }

  // Fast Network-First (1.8s timeout) -> Instant Cache fallback (always fresh online, fast offline!)
  event.respondWith(
    (async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const fresh = await fetchWithTimeout(request, 1800);
        if (fresh && fresh.status === 200) {
          cache.put(request, fresh.clone()).catch(() => {});
          return fresh;
        }
      } catch {
        // offline or slow network -> use cache immediately
      }

      const cached =
        (await cache.match(request, { ignoreVary: true, ignoreSearch: true })) ||
        (request.mode === 'navigate'
          ? (await cache.match('./index.html', { ignoreVary: true })) ||
            (await cache.match('./', { ignoreVary: true }))
          : null);

      return cached || new Response('Offline', { status: 503 });
    })()
  );
});
