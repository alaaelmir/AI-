// #121: keeps a copy of the app's own files, so the web app can open without a connection.
// Network first: online users always get the newest version. Requests to other origins
// (Supabase) are never cached, so no student data is stored here.
const CACHE = 'app-shell-v1';

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    const cache = await caches.open(CACHE);
    const page = await fetch('./', { cache: 'reload' });
    const html = await page.clone().text();
    await cache.put('./', page);
    // The page that installed us loaded before we could see its scripts, so fetch them now.
    const files = [...html.matchAll(/(?:src|href)="([^"]+)"/g)]
      .map((m) => new URL(m[1], self.location.href))
      .filter((url) => url.origin === self.location.origin)
      .map((url) => url.href);
    await cache.addAll(files);
    await self.skipWaiting();
  })());
});

self.addEventListener('activate', (event) => event.waitUntil(self.clients.claim()));

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET' || new URL(request.url).origin !== self.location.origin) return;
  event.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const key = request.mode === 'navigate' ? './' : request;
    try {
      const response = await fetch(request);
      if (response.ok) await cache.put(key, response.clone());
      return response;
    } catch (error) {
      const saved = await cache.match(key);
      if (saved) return saved;
      throw error;
    }
  })());
});
