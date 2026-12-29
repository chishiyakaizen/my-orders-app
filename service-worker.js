self.addEventListener('push', (event) => {
  let data = {
    title: 'Location Update',
    body: 'Tap to open and refresh your live location.',
    url: '/'
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      data = { ...data, ...parsed };
    } catch (_) {
      data.body = event.data.text() || data.body;
    }
  }

  event.waitUntil(
    self.registration.showNotification(data.title, {
      body: data.body,
      tag: data.orderId ? `loc-${data.orderId}` : 'loc-update',
      renotify: true,
      data: { url: data.url || '/' }
    })
  );
});

self.addEventListener('message', (event) => {
  const msg = event.data;
  if (!msg || msg.type !== 'SHOW_LOCAL_TEST_PUSH' || !msg.payload) return;
  const { title, body, url, orderId } = msg.payload;
  event.waitUntil(
    self.registration.showNotification(title || 'Location Update', {
      body: body || 'Tap to refresh live location.',
      tag: orderId ? `loc-${orderId}` : 'loc-test',
      renotify: true,
      data: { url: url || '/' }
    })
  );
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const targetUrl = (event.notification.data && event.notification.data.url) || '/';

  event.waitUntil(
    clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ('focus' in client) {
          client.navigate(targetUrl);
          return client.focus();
        }
      }
      if (clients.openWindow) {
        return clients.openWindow(targetUrl);
      }
      return null;
    })
  );
});
