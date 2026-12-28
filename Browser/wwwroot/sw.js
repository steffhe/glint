// Shows notifications when Glint is closed, and opens the copy that offline.js keeps when there is no connection.
// With a connection, everything comes from the site, so Glint is always the latest version.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

const pages = () => self.clients.matchAll({ type: 'window', includeUncontrolled: true });

self.addEventListener('push', event => event.waitUntil((async () => {
  const { id, kind, title, body, at } = event.data.json();
  // Glint is telling you itself.
  if ((await pages()).some(({ visibilityState }) => visibilityState === 'visible')) return;
  await self.registration.showNotification(title, {
    body, tag: id, renotify: true, timestamp: at, icon: './icon-192.png', badge: './badge.png', data: { kind }
  });
})()));

self.addEventListener('notificationclick', event => {
  event.notification.close();
  event.waitUntil((async () => {
    const [page] = await pages(), { kind } = event.notification.data;
    if (!page) return self.clients.openWindow(`./?about=${kind}`);
    page.postMessage({ about: kind });
    return page.focus();
  })());
});

// The pages that were opened from the copy. All their files come from there too, so old and new never meet.
const offline = new Set();
const patience = 5000;

async function kept() {
  for (const name of await caches.keys()) {
    const copy = name.startsWith('glint-') && await caches.open(name);
    if (copy && await copy.match('./kept')) return copy;
  }
  return null;
}

async function openPage({ request, resultingClientId }) {
  const copy = await kept();
  if (!copy) return fetch(request);
  try {
    // On a train there is often a connection that leads nowhere.
    const response = await Promise.race([fetch(request), new Promise((_, stop) => setTimeout(stop, patience, new Error('Slow')))]);
    if (response.status < 500) return response;
  } catch { /* No connection. */ }
  offline.add(resultingClientId);
  return copy.match('./index.html');
}

async function openFile({ request, clientId }) {
  const find = async () => (await kept())?.match(request, { ignoreSearch: true });
  if (offline.has(clientId)) return await find() ?? fetch(request);
  try { return await fetch(request); } catch (error) {
    const found = await find();
    if (found) return found;
    throw error;
  }
}

self.addEventListener('fetch', event => {
  const { request } = event, { scope } = self.registration;
  if (request.method !== 'GET' || !request.url.startsWith(scope) || request.url === `${scope}files.json`) return;
  event.respondWith(request.mode === 'navigate' ? openPage(event) : openFile(event));
});
