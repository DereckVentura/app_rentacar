const CACHE = 'autorent-offline-v4';
const OFFLINE = '/offline.html';

self.addEventListener('install', event => {
  event.waitUntil(caches.open(CACHE).then(cache => cache.add(OFFLINE)).then(() => self.skipWaiting()));
});
self.addEventListener('activate', event => {
  event.waitUntil(caches.keys().then(keys => Promise.all(keys
    .filter(key => key.startsWith('autorent-offline-') && key !== CACHE)
    .map(key => caches.delete(key)))).then(() => self.clients.claim()));
});
self.addEventListener('fetch', event => {
  if (event.request.mode === 'navigate' && new URL(event.request.url).origin === self.location.origin) {
    event.respondWith(fetch(event.request).catch(() => caches.match(OFFLINE)));
  }
});
self.addEventListener('push', event => {
  event.waitUntil((async () => {
    await self.registration.showNotification('AutoRent', {
      body: 'Tienes novedades en el centro de avisos.', icon: '/brand/logo.png', tag: 'autorent',
      data: { url: '/?avisos=1' },
    });
    if (!self.navigator.setAppBadge) return;
    try {
      const response = await fetch('/api/v1/notifications?limit=1',{cache:'no-store'});
      if (response.ok) {
        const body = await response.json();
        await self.navigator.setAppBadge(body.data.unread);
      }
    } catch { /* The notification still opens the inbox. */ }
  })());
});
self.addEventListener('notificationclick', event => {
  event.notification.close();
  const url = new URL(event.notification.data?.url || '/?avisos=1', self.location.origin);
  if (url.origin !== self.location.origin) return;
  event.waitUntil(self.clients.openWindow(url.href));
});
