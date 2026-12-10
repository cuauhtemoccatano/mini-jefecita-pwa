/**
 * Respaldo en archivo: todo lo que la app guarda en este dispositivo, en un JSON que
 * el usuario guarda donde quiera (p. ej. iCloud Drive desde el menú Compartir).
 * Sirve aunque se pierda la Llave Maestra o se cambie de teléfono.
 *
 * El archivo NO va cifrado (si lo estuviera con la llave, perder la llave lo haría
 * inútil): la pantalla lo advierte.
 */
const FORMAT = 'mini-jefecita-respaldo';
const STORE_KEY = 'mini-jefecita-storage';
const LOCAL_KEYS = ['mqa_journal_entries', 'mqa_reminders', 'mqa_exercise_history'];

export function buildBackup(storage = localStorage, version = '') {
  const read = (k) => { try { return JSON.parse(storage.getItem(k)); } catch { return null; } };
  const app = read(STORE_KEY)?.state || {};
  return {
    format: FORMAT,
    version: 1,
    appVersion: version,
    exportedAt: new Date().toISOString(),
    userData: app.userData || null,
    healthData: app.healthData || null,
    local: Object.fromEntries(LOCAL_KEYS.map((k) => [k, read(k)])),
  };
}

/** Valida un respaldo y lo escribe. Lanza un Error con mensaje para la persona. */
export function applyBackup(backup, storage = localStorage) {
  if (!backup || backup.format !== FORMAT || !backup.userData) {
    throw new Error('Ese archivo no es un respaldo de Mini Jefecita.');
  }
  let current = {};
  try { current = JSON.parse(storage.getItem(STORE_KEY)) || {}; } catch { /* vacío */ }
  const state = { ...(current.state || {}), userData: { ...backup.userData, onboarded: true } };
  if (backup.healthData) state.healthData = backup.healthData;
  storage.setItem(STORE_KEY, JSON.stringify({ ...current, state }));
  for (const k of LOCAL_KEYS) {
    if (Array.isArray(backup.local?.[k])) storage.setItem(k, JSON.stringify(backup.local[k]));
  }
}

export function backupFileName(date = new Date()) {
  const d = date.toISOString().slice(0, 10);
  return `mini-jefecita-respaldo-${d}.json`;
}

/** Guarda el archivo: menú Compartir en iPhone/iPad (Guardar en Archivos), descarga en Mac. */
export async function saveBackupFile(backup) {
  const name = backupFileName();
  const blob = new Blob([JSON.stringify(backup, null, 2)], { type: 'application/json' });
  const file = new File([blob], name, { type: 'application/json' });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], title: 'Respaldo de Mini Jefecita' }); return 'shared'; }
    catch (e) { if (e.name === 'AbortError') return 'cancelled'; }
  }
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: name });
  document.body.appendChild(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
  return 'downloaded';
}
