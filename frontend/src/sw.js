/// <reference lib="webworker" />
import { clientsClaim } from 'workbox-core'
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching'
import { NavigationRoute, registerRoute } from 'workbox-routing'
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies'
import { ExpirationPlugin } from 'workbox-expiration'

clientsClaim()
cleanupOutdatedCaches()

self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') self.skipWaiting()
})

const offlineNavigation = (options) => createHandlerBoundToURL('/index.html')(options)
registerRoute(new NavigationRoute(async (options) => {
  try {
    // Return every HTTP response, including a hosting security checkpoint.
    // Only a network failure may fall back to the precached app shell.
    return await fetch(options.request, { cache: 'no-store' })
  } catch {
    return offlineNavigation(options)
  }
}, { denylist: [/^\/api\//] }))
// Navigation must take priority over the precache route, including / and /index.html.
precacheAndRoute(self.__WB_MANIFEST)
registerRoute(({ request, url }) => url.origin === self.location.origin && ['style', 'script'].includes(request.destination), new StaleWhileRevalidate({
  cacheName: 'anirecord-static-v2',
  plugins: [new ExpirationPlugin({ maxEntries: 80, maxAgeSeconds: 30 * 24 * 60 * 60, purgeOnQuotaError: true })],
}))
registerRoute(({ request, url }) => url.origin === self.location.origin && request.destination === 'font', new CacheFirst({
  cacheName: 'anirecord-fonts-v2',
  plugins: [new ExpirationPlugin({ maxEntries: 16, maxAgeSeconds: 365 * 24 * 60 * 60, purgeOnQuotaError: true })],
}))
registerRoute(({ request, url }) => url.origin === self.location.origin && !url.pathname.startsWith('/api/') && request.destination === 'image', new CacheFirst({
  cacheName: 'anirecord-images-v2',
  plugins: [new ExpirationPlugin({ maxEntries: 240, maxAgeSeconds: 30 * 24 * 60 * 60, purgeOnQuotaError: true })],
}))

self.addEventListener('activate', (event) => {
  const obsolete = new Set(['anirecord-static-v1', 'anirecord-fonts-v1', 'anirecord-images-v1'])
  event.waitUntil(caches.keys().then((names) => Promise.all(names.filter((name) => obsolete.has(name)).map((name) => caches.delete(name)))))
})

self.addEventListener('push', (event) => {
  let data
  try { data = event.data?.json() || {} } catch { data = { body: event.data?.text() || 'Hay una novedad en AniRecord.' } }
  event.waitUntil(self.registration.showNotification(data.title || 'AniRecord', {
    body: data.body || 'Hay una novedad en tu biblioteca.',
    icon: data.icon || '/pwa-notification-192x192.png',
    badge: '/pwa-badge-96x96.png',
    tag: data.tag || 'anirecord-update',
    renotify: false,
    data: { url: data.url || '/notificaciones' },
  }))
})

self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  const destination = new URL(event.notification.data?.url || '/', self.location.origin).href
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(async (windows) => {
    const existing = windows.find((client) => new URL(client.url).origin === self.location.origin)
    if (existing) { await existing.focus(); return existing.navigate(destination) }
    return self.clients.openWindow(destination)
  }))
})
