/* Loaded into the generated service worker (see vite.config.ts → workbox.importScripts).
   Shows reminders sent by the API and opens the right page when tapped. */
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'FrankMed', body: event.data ? event.data.text() : '' };
  }

  const title = data.title || 'FrankMed';
  event.waitUntil(
    self.registration.showNotification(title, {
      body: data.body || '',
      icon: data.icon || '/icons/pill-192.svg',
      badge: data.badge || '/icons/pill-192.svg',
      tag: data.tag,
      // With a tag, a new notification silently replaces an older one; renotify makes it buzz again
      renotify: !!(data.tag && data.renotify),
      data: data.data || {},
      requireInteraction: !!data.requireInteraction,
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const url = (event.notification.data && event.notification.data.url) || '/';
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clients) => {
      for (const client of clients) {
        if ('focus' in client) {
          client.navigate(url);
          return client.focus();
        }
      }
      return self.clients.openWindow(url);
    })
  );
});
