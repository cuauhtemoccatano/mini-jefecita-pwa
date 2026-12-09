/**
 * src/js/cache_utils.js
 * Limpieza de cachés de la app SIN tocar los modelos de IA ya descargados.
 *  · transformers-cache → donde Transformers.js guarda los pesos (useBrowserCache)
 *  · neural-weights     → caché del service worker para huggingface/CDNs
 *  · google-fonts       → tipografías
 */
export const PRESERVED_CACHES = ['transformers-cache', 'neural-weights', 'mqa-model-parts'];

export const isPreservedCache = (name) => PRESERVED_CACHES.some((p) => name.includes(p));

/**
 * @param {object} [opts]
 * @param {boolean} [opts.keepPrecache=false] conserva el precache de Workbox
 *   (úsalo si el service worker sigue registrado: él mismo lo renueva por revisión).
 */
export async function clearAppCaches({ keepPrecache = false } = {}) {
  if (typeof caches === 'undefined') return;
  const keys = await caches.keys();
  await Promise.all(
    keys
      .filter((k) => !isPreservedCache(k))
      .filter((k) => !(keepPrecache && k.startsWith('workbox-precache')))
      .map((k) => caches.delete(k))
  );
}
