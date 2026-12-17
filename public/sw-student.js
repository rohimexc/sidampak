self.addEventListener('install', () => {
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// Pass-through fetch listener agar memenuhi syarat instalasi PWA tanpa men-cache API/HTML lama
self.addEventListener('fetch', () => {});

self.addEventListener('push', (event) => {
  let payload = {};
  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }

  const title = payload.title || 'SIDAMPAK - Pembaruan Review';
  const options = {
    body: payload.body || 'Ada pembaruan status pada Logbook atau Laporan Akhir Anda.',
    icon: '/untad.png',
    badge: '/untad.png',
    tag: payload.tag || 'sidampak-student-update',
    renotify: true,
    vibrate: [120, 60, 120],
    data: {
      url: payload.url || '/',
    },
  };

  event.waitUntil(
    Promise.all([
      self.registration.showNotification(title, options),
      typeof self.navigator?.setAppBadge === 'function' && typeof payload.badgeCount === 'number'
        ? self.navigator.setAppBadge(payload.badgeCount).catch(() => {})
        : Promise.resolve(),
    ]),
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = event.notification?.data?.url || '/';

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (!client.url.includes('/reviewer.html') && !client.url.includes('/admin') && 'focus' in client) {
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    }),
  );
});
