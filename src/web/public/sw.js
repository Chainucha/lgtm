// Shows a message from lgtm while the page is closed. It keeps no pages, so an update of lgtm always shows.
self.addEventListener('push', (event) => {
  const { title, body, navigate, tag, app_badge } = event.data.json().notification;
  event.waitUntil(Promise.all([
    self.registration.showNotification(title, { body, tag, renotify: true, icon: '/icon-192.png', data: { navigate } }),
    self.navigator.setAppBadge?.(Number(app_badge)),
  ]));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const { navigate } = event.notification.data;
  event.waitUntil((async () => {
    const [open] = await self.clients.matchAll({ type: 'window' });
    if (!open) return self.clients.openWindow(navigate);
    await open.focus();
    open.postMessage({ navigate });
  })());
});
