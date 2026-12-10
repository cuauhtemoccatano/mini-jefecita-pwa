/**
 * Respaldo en archivo: todo lo que la app guarda en este dispositivo, en un JSON que
 * el usuario guarda donde quiera (p. ej. iCloud Drive desde el menú Compartir).
 * Sirve aunque se pierda la Llave Maestra o se cambie de teléfono.
 *
 * El archivo va cifrado con una contraseña que se elige al guardarlo (AES-GCM, llave
 * derivada con PBKDF2 y sal aleatoria). Es independiente de la Llave Maestra: así sirve
 * aunque esa se pierda, siempre que se recuerde la del respaldo.
 */
const FORMAT = 'mini-jefecita-respaldo';
const ENC_FORMAT = 'mini-jefecita-respaldo-cifrado';
const ITERATIONS = 310000;

const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const unb64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));

async function backupKey(password, salt) {
  const base = await crypto.subtle.importKey('raw', new TextEncoder().encode(password), 'PBKDF2', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: ITERATIONS, hash: 'SHA-256' },
    base, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
}

export async function encryptBackup(backup, password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await backupKey(password, salt);
  const data = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, new TextEncoder().encode(JSON.stringify(backup)));
  return { format: ENC_FORMAT, version: 1, exportedAt: backup.exportedAt, salt: b64(salt), iv: b64(iv), data: b64(data) };
}

export const isEncryptedBackup = (obj) => obj?.format === ENC_FORMAT;

export async function decryptBackup(obj, password) {
  try {
    const key = await backupKey(password, unb64(obj.salt));
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv: unb64(obj.iv) }, key, unb64(obj.data));
    return JSON.parse(new TextDecoder().decode(plain));
  } catch {
    throw new Error('La contraseña del respaldo no es correcta.');
  }
}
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
