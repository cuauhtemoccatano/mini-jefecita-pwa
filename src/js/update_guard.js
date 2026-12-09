/**
 * src/js/update_guard.js
 * Detector de versión para Safari / PWA en iOS.
 *
 * Compara el build que está corriendo (__BUILD_ID__, horneado en el bundle) con
 * /version.json del servidor. Si difieren:
 *   1. pide al service worker que se actualice y espera a que tome control (máx. 6 s),
 *   2. limpia cachés de la app (no los modelos de IA),
 *   3. recarga UNA vez por build nuevo (evita bucles si algo sale mal).
 * Se ejecuta al abrir la app y cada vez que vuelve a primer plano: en iOS una PWA
 * instalada casi nunca se "abre" de cero, solo se reanuda.
 */
import { clearAppCaches } from './cache_utils.js';

const RELOAD_KEY = 'mqa_reloaded_for_build';
const MIN_INTERVAL_MS = 30 * 1000;

let lastCheck = 0;
let checking = false;
const listeners = new Set();
let state = { current: __APP_VERSION__, build: __BUILD_ID__, latest: null, latestBuild: null, stale: false };

export const getUpdateState = () => state;
export function subscribeUpdate(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}
function setState(patch) {
  state = { ...state, ...patch };
  listeners.forEach((fn) => fn(state));
}

function waitForController(ms) {
  return new Promise((resolve) => {
    if (!('serviceWorker' in navigator)) return resolve(false);
    const done = (v) => { clearTimeout(t); navigator.serviceWorker.removeEventListener('controllerchange', onChange); resolve(v); };
    const onChange = () => done(true);
    const t = setTimeout(() => done(false), ms);
    navigator.serviceWorker.addEventListener('controllerchange', onChange);
  });
}

/** @returns {Promise<boolean>} true si va a recargar */
export async function checkForUpdate({ force = false } = {}) {
  if (checking || (!force && Date.now() - lastCheck < MIN_INTERVAL_MS)) return false;
  checking = true;
  lastCheck = Date.now();
  try {
    const res = await fetch('/version.json?t=' + Date.now(), { cache: 'no-store' });
    if (!res.ok) return false;
    const server = await res.json();
    if (!server?.buildId) return false;

    const stale = server.buildId !== __BUILD_ID__;
    setState({ latest: server.version, latestBuild: server.buildId, stale });
    if (!stale) {
      sessionStorage.removeItem(RELOAD_KEY);
      return false;
    }

    // Ya recargamos por este build y seguimos en el viejo: no insistir (lo verá en Inicio)
    if (sessionStorage.getItem(RELOAD_KEY) === server.buildId) return false;
    sessionStorage.setItem(RELOAD_KEY, server.buildId);

    console.log(`🔄 MQA: ${__APP_VERSION__} (${__BUILD_ID__}) → ${server.version} (${server.buildId})`);
    if ('serviceWorker' in navigator) {
      const reg = await navigator.serviceWorker.getRegistration();
      if (reg) {
        await reg.update().catch(() => {});
        if (reg.installing || reg.waiting) {
          reg.waiting?.postMessage({ type: 'SKIP_WAITING' });
          await waitForController(6000);
        }
      }
    }
    await clearAppCaches({ keepPrecache: true });
    window.location.reload();
    return true;
  } catch {
    // Sin red o en desarrollo: seguimos con normalidad
    return false;
  } finally {
    checking = false;
  }
}

/** Vigila el regreso a primer plano (iOS reanuda la PWA sin recargarla). */
export function watchForUpdates() {
  const onVisible = () => { if (document.visibilityState === 'visible') checkForUpdate(); };
  document.addEventListener('visibilitychange', onVisible);
  window.addEventListener('pageshow', (e) => { if (e.persisted) checkForUpdate({ force: true }); });
  window.addEventListener('online', () => checkForUpdate({ force: true }));
}
