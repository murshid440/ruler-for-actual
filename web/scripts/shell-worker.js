self.addEventListener('install', (event) => {
  event.waitUntil(
    (async () => {
      const cache = await caches.open(CACHE);
      await Promise.all(
        SHELL.map(async (name) => {
          const res = await fetch(name, { redirect: 'error', cache: 'reload' });
          if (!res.ok || (name !== '/index.html' && res.headers.get('content-type')?.includes('text/html')))
            throw Error('Shell unavailable');
          await cache.put(name, res);
        }),
      );
    })(),
  );
});
self.addEventListener('activate', (event) =>
  event.waitUntil(
    (async () => {
      for (const name of await caches.keys())
        if (name.startsWith('ruler-') && name !== CACHE) await caches.delete(name);
      await self.clients.claim();
    })(),
  ),
);
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);
  if (event.request.method !== 'GET' || url.origin !== self.location.origin || url.search) return;
  const path = url.pathname === '/' ? '/index.html' : url.pathname;
  if (!SHELL.includes(path)) return;
  // Network-first HTML avoids stranding clients on a previous build.
  if (path === '/index.html') {
    event.respondWith(fetch(event.request).catch(async () => (await caches.open(CACHE)).match(path)));
  } else
    event.respondWith(caches.open(CACHE).then(async (c) => (await c.match(path)) || fetch(event.request)));
});
