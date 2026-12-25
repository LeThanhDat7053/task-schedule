/// <reference lib="webworker" />
// =============================================================================
// Service Worker (vite-plugin-pwa, strategy injectManifest)
//  - Precache app shell (HTML/JS/CSS/icon) → mở app offline
//  - SPA navigation fallback → index.html
//  - Runtime cache: ảnh đính kèm (Supabase Storage), font
//  - Web Push: hiển thị thông báo khi app đóng
//  - notificationclick: mở / focus app đúng task
//  - Background Sync: đánh thức app để đẩy outbox khi có mạng lại
// Dữ liệu task KHÔNG cache qua SW — đã nằm trong IndexedDB (offline-first).
// =============================================================================
import { cleanupOutdatedCaches, createHandlerBoundToURL, precacheAndRoute } from 'workbox-precaching';
import { NavigationRoute, registerRoute } from 'workbox-routing';
import { CacheFirst, StaleWhileRevalidate } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';
import { clientsClaim } from 'workbox-core';

declare let self: ServiceWorkerGlobalScope & { __WB_MANIFEST: Array<{ url: string; revision: string | null }> };

// ---------------------------------------------------------------- App shell
precacheAndRoute(self.__WB_MANIFEST);
cleanupOutdatedCaches();

registerRoute(
  new NavigationRoute(createHandlerBoundToURL('index.html'), {
    denylist: [/^\/auth\/v1/, /^\/rest\/v1/, /\/[^/?]+\.[^/]+$/],
  }),
);

// Ảnh/file đính kèm: URL ký số có token thay đổi → bỏ query khi làm cache key
registerRoute(
  ({ url }) => url.hostname.endsWith('.supabase.co') && url.pathname.includes('/storage/v1/object/sign/'),
  new CacheFirst({
    cacheName: 'attachments',
    plugins: [
      new ExpirationPlugin({ maxEntries: 150, maxAgeSeconds: 30 * 24 * 60 * 60, purgeOnQuotaError: true }),
      { cacheKeyWillBeUsed: async ({ request }) => request.url.split('?')[0] },
    ],
  }),
);

registerRoute(
  ({ request }) => request.destination === 'font',
  new StaleWhileRevalidate({ cacheName: 'fonts', plugins: [new ExpirationPlugin({ maxEntries: 20 })] }),
);

// ---------------------------------------------------------------- Lifecycle
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') void self.skipWaiting();
});
clientsClaim();

// ---------------------------------------------------------------- Push
interface PushPayload {
  title?: string;
  body?: string;
  tag?: string;
  url?: string;
  taskId?: string;
  priority?: string;
  alarm?: boolean;
  vibrate?: number[];
}

self.addEventListener('push', (event) => {
  let data: PushPayload = {};
  try {
    data = event.data?.json() ?? {};
  } catch {
    data = { title: 'Lịch Việc', body: event.data?.text() };
  }

  const options = {
    body: data.body ?? '',
    tag: data.tag,
    icon: '/icons/pwa-192x192.png',
    badge: '/icons/pwa-64x64.png',
    vibrate: data.vibrate ?? [200, 100, 200],
    requireInteraction: data.alarm || data.priority === 'high',
    renotify: true,
    data: { url: data.url ?? '/', taskId: data.taskId },
    actions: [
      { action: 'open', title: 'Xem' },
      { action: 'dismiss', title: 'Đóng' },
    ],
  };

  event.waitUntil(self.registration.showNotification(data.title ?? 'Nhắc việc', options as NotificationOptions));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  if (event.action === 'dismiss') return;
  const url: string = event.notification.data?.url ?? '/';

  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      const client = all.find((c) => new URL(c.url).origin === self.location.origin) as WindowClient | undefined;
      if (client) {
        await client.focus();
        client.postMessage({ type: 'OPEN_URL', url });
        return;
      }
      await self.clients.openWindow(url);
    })(),
  );
});

// ---------------------------------------------------------------- Background Sync
// Chromium hỗ trợ; Safari/Firefox → app tự đồng bộ khi sự kiện "online" hoặc khi mở lại.
self.addEventListener('sync' as keyof ServiceWorkerGlobalScopeEventMap, ((event: ExtendableEvent & { tag: string }) => {
  if (event.tag !== 'outbox-sync') return;
  event.waitUntil(
    (async () => {
      const all = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      all.forEach((c) => c.postMessage({ type: 'SYNC_REQUEST' }));
    })(),
  );
}) as EventListener);
