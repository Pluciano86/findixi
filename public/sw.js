// Service worker de Findixi: solo muestra los avisos (notificaciones) de Mi agenda.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()));

self.addEventListener('push', (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data?.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || 'Findixi', {
    body: d.body || '',
    icon: d.icon || 'https://zgjaxanqfkweslkxtayt.supabase.co/storage/v1/object/public/findixi/loader.png',
    image: d.image || undefined,
    data: { url: d.url || '/' },
    tag: d.tag || undefined,
  }));
});

self.addEventListener('notificationclick', (e) => {
  e.notification.close();
  const url = new URL(e.notification.data?.url || '/', self.location.origin).href;
  e.waitUntil((async () => {
    const tabs = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
    const t = tabs.find((c) => c.url === url);
    if (t) return t.focus();
    return self.clients.openWindow(url);
  })());
});
