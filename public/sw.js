self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.title || 'ZAIN HUB', {
    body: d.body || '', icon: '/icons/icon-192.png', dir: 'rtl', lang: 'ar', data: { url: d.url || '/notifications' },
  }));
});
self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.location.origin).href;
  e.waitUntil(clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const win = list[0];
    return win ? win.focus().then((w) => w.navigate(url)).catch(() => clients.openWindow(url)) : clients.openWindow(url);
  }));
});
