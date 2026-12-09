import { precacheAndRoute, cleanupOutdatedCaches } from 'workbox-precaching';
import { registerRoute } from 'workbox-routing';
import { StaleWhileRevalidate, CacheFirst, NetworkFirst } from 'workbox-strategies';
import { ExpirationPlugin } from 'workbox-expiration';

// ── 1. Limpieza y Precaching ───────────────────────────────────────────────
cleanupOutdatedCaches();
precacheAndRoute(self.__WB_MANIFEST);

// ── 2. INSTALL: skipWaiting inmediato ─────────────────────────────────────
// Safari fix: el nuevo SW toma control sin esperar a que el viejo suelte.
// Esto resuelve el problema de PWA en home screen que nunca actualiza.
self.addEventListener('install', (event) => {
  self.skipWaiting();
});

// ── 3. ACTIVATE: reclamar clientes y borrar SOLO cachés obsoletos ──────────
// No se toca el precache de Workbox (lo administra cleanupOutdatedCaches),
// ni los modelos de IA (transformers-cache / neural-weights), ni las fuentes.
const LEGACY_RUNTIME_CACHES = ['root-page', 'root-page-v2', 'static-resources'];

self.addEventListener('activate', (event) => {
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches.keys().then((cacheNames) =>
        Promise.all(
          cacheNames
            .filter((name) => LEGACY_RUNTIME_CACHES.includes(name))
            .map((name) => caches.delete(name))
        )
      ),
    ])
  );
});

// ── 4. Mensaje SKIP_WAITING (compatibilidad legacy) ────────────────────────
self.addEventListener('message', (event) => {
  if (event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// ── 5. Navegación (index.html): SIEMPRE red primero ──────────────────────────
// index.html NO va en el precache (ver globIgnores en vite.config.js). Si fuera
// precacheado, Safari abriría siempre el HTML viejo -> bundle viejo, hasta que el
// SW nuevo terminara de instalarse (cosa que iOS interrumpe a menudo).
// Con red: HTML nuevo -> bundle nuevo. Sin red (3 s): última copia guardada.
registerRoute(
  ({ request }) => request.mode === 'navigate',
  new NetworkFirst({
    cacheName: 'root-page-v3',
    networkTimeoutSeconds: 3,
    plugins: [new ExpirationPlugin({ maxEntries: 5 })],
  })
);

// ── 6. Google Fonts ────────────────────────────────────────────────────────
registerRoute(
  ({ url }) =>
    url.origin === 'https://fonts.googleapis.com' ||
    url.origin === 'https://fonts.gstatic.com',
  new CacheFirst({
    cacheName: 'google-fonts',
    plugins: [new ExpirationPlugin({ maxEntries: 20, maxAgeSeconds: 365 * 24 * 60 * 60 })],
  })
);

// ── 7. Pesos de modelos IA — nunca se invalidan entre versiones de app ──────
registerRoute(
  ({ url }) =>
    url.host === 'huggingface.co' ||
    url.host === 'cdn.jsdelivr.net' ||
    url.host === 'cdnjs.cloudflare.com',
  new CacheFirst({
    cacheName: 'neural-weights',
    plugins: [new ExpirationPlugin({ maxEntries: 50, maxAgeSeconds: 30 * 24 * 60 * 60 })],
  })
);

// ── 8. Assets estáticos ────────────────────────────────────────────────────
registerRoute(
  ({ request }) =>
    request.destination === 'script' ||
    request.destination === 'style' ||
    request.destination === 'image',
  new StaleWhileRevalidate({ cacheName: 'static-resources-v2' })
);
