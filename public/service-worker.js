const CACHE_NAME = 'amvs-pwa-v5';
const APP_SHELL = [
  new URL('./', self.registration.scope).href,
  new URL('./manifest.webmanifest', self.registration.scope).href,
  new URL('./icons/icon-192.png', self.registration.scope).href,
  new URL('./icons/icon-512.png', self.registration.scope).href,
  new URL('./icons/icon-maskable-512.png', self.registration.scope).href,
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then(async (cache) => {
        const appShellUrl = new URL('./', self.registration.scope);
        const appShellResponse = await fetch(new Request(appShellUrl.href, { cache: 'reload' }));
        if (!appShellResponse.ok) {
          throw new Error(`No se pudo actualizar el shell de la aplicación (${appShellResponse.status}).`);
        }
        await cache.put(appShellUrl.href, appShellResponse);
        await cache.addAll(APP_SHELL.filter((url) => url !== appShellUrl.href));
      })
      .then(() => self.skipWaiting()),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((cacheNames) => Promise.all(
        cacheNames
          .filter((cacheName) => cacheName.startsWith('amvs-pwa-') && cacheName !== CACHE_NAME)
          .map((cacheName) => caches.delete(cacheName)),
      ))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    const data = event.data ? event.data.json() : {};
    payload = data && typeof data === 'object' ? data : {};
  } catch {
    payload = {};
  }

  const scopeUrl = new URL(self.registration.scope);
  const requestedPath = typeof payload.path === 'string' ? payload.path : '/';
  const safePath = requestedPath.startsWith('/')
    && !requestedPath.startsWith('//')
    && !requestedPath.includes('\\')
    && !requestedPath.includes('?')
    && !requestedPath.includes('#')
    && !requestedPath.split('/').some((part) => part === '.' || part === '..')
    ? requestedPath.slice(1)
    : '';
  const targetUrl = new URL(safePath, scopeUrl);
  const clickUrl = targetUrl.origin === scopeUrl.origin && targetUrl.href.startsWith(scopeUrl.href)
    ? targetUrl.href
    : scopeUrl.href;
  const title = typeof payload.title === 'string' && payload.title.trim()
    ? payload.title.slice(0, 160)
    : 'AM VS';
  const options = {
    body: typeof payload.body === 'string' ? payload.body.slice(0, 1200) : 'Tienes un nuevo aviso.',
    icon: new URL('./icons/icon-192.png', scopeUrl).href,
    badge: new URL('./icons/icon-192.png', scopeUrl).href,
    tag: typeof payload.id === 'string' ? `amvs-${payload.id}` : 'amvs-notification',
    data: { url: clickUrl },
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const scopeUrl = new URL(self.registration.scope);
  const requestedUrl = event.notification.data && typeof event.notification.data.url === 'string'
    ? new URL(event.notification.data.url, scopeUrl)
    : scopeUrl;
  const targetUrl = requestedUrl.origin === scopeUrl.origin && requestedUrl.href.startsWith(scopeUrl.href)
    ? requestedUrl.href
    : scopeUrl.href;

  event.waitUntil((async () => {
    const windows = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    for (const client of windows) {
      if (client.url.startsWith(scopeUrl.href)) {
        await client.navigate(targetUrl);
        return client.focus();
      }
    }
    return self.clients.openWindow(targetUrl);
  })());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;

  const requestUrl = new URL(request.url);
  const scopeUrl = new URL(self.registration.scope);
  if (requestUrl.origin !== scopeUrl.origin || !requestUrl.href.startsWith(scopeUrl.href)) return;

  if (request.mode === 'navigate') {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE_NAME);
      try {
        const response = await fetch(request);
        if (response.ok) {
          await cache.put(request, response.clone());
          return response;
        }
        if (response.status !== 404) return response;
      } catch {
        const cachedPage = await cache.match(request);
        if (cachedPage) return cachedPage;
      }

      return (await cache.match(new URL('./', scopeUrl).href)) ?? Response.error();
    })());
    return;
  }

  event.respondWith((async () => {
    const cache = await caches.open(CACHE_NAME);
    const cachedResponse = await cache.match(request);
    if (cachedResponse) return cachedResponse;

    const response = await fetch(request);
    if (response.ok) await cache.put(request, response.clone());
    return response;
  })());
});
