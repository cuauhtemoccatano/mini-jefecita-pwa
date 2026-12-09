// ---------------------------------------------------------
// js/crypto_engine.js - Encriptación AES-GCM client-side
// Los datos se encriptan ANTES de salir del dispositivo.
//
// Llave Maestra (v2):
//   · La llave AES se deriva de la contraseña con PBKDF2 y una sal fija de la app,
//     así la misma contraseña produce la misma llave en cualquier dispositivo.
//   · El "vault id" (usado como device_id en Supabase) también se deriva de la
//     contraseña, con otra sal. Así la recuperación encuentra los mismos datos.
//   · La llave se guarda como CryptoKey NO extraíble en IndexedDB: sobrevive a
//     recargas sin exponer los bytes de la llave.
// ---------------------------------------------------------

const ALGO = 'AES-GCM';
const KEY_LENGTH = 256;
const ITERATIONS = 310000;
const ENC_SALT = 'mini-jefecita/vault/enc/v2';
const ID_SALT = 'mini-jefecita/vault/id/v2';

const IDB_NAME = 'mqa-vault';
const IDB_STORE = 'keys';
const IDB_KEY = 'master';

let _cryptoKey = null;

// Exportado solo para testing
export function resetCryptoInternal() {
    _cryptoKey = null;
}

async function pbkdf2Bits(password, salt, bits) {
    const enc = new TextEncoder();
    const pwKey = await crypto.subtle.importKey('raw', enc.encode(password), 'PBKDF2', false, ['deriveBits', 'deriveKey']);
    return crypto.subtle.deriveBits(
        { name: 'PBKDF2', salt: enc.encode(salt), iterations: ITERATIONS, hash: 'SHA-256' },
        pwKey,
        bits
    );
}

// ---------------------------------------------------------
// IndexedDB mínimo para persistir la CryptoKey
// ---------------------------------------------------------
function openVaultDB() {
    return new Promise((resolve, reject) => {
        if (typeof indexedDB === 'undefined') return reject(new Error('NO_IDB'));
        const req = indexedDB.open(IDB_NAME, 1);
        req.onupgradeneeded = () => req.result.createObjectStore(IDB_STORE);
        req.onsuccess = () => resolve(req.result);
        req.onerror = () => reject(req.error);
    });
}

async function idbRequest(mode, fn) {
    const db = await openVaultDB();
    try {
        return await new Promise((resolve, reject) => {
            const tx = db.transaction(IDB_STORE, mode);
            const req = fn(tx.objectStore(IDB_STORE));
            req.onsuccess = () => resolve(req.result);
            req.onerror = () => reject(req.error);
        });
    } finally {
        db.close();
    }
}

async function persistKey(key) {
    try { await idbRequest('readwrite', (s) => s.put(key, IDB_KEY)); }
    catch (e) { console.warn('MQA: No se pudo persistir la llave:', e.message); }
}

async function loadPersistedKey() {
    try { return (await idbRequest('readonly', (s) => s.get(IDB_KEY))) || null; }
    catch { return null; }
}

export async function clearVault() {
    _cryptoKey = null;
    try { await idbRequest('readwrite', (s) => s.delete(IDB_KEY)); } catch { /* sin IDB */ }
}

// ---------------------------------------------------------
// Vault id determinista a partir de la contraseña (formato UUID)
// ---------------------------------------------------------
export async function deriveVaultId(password) {
    const bytes = new Uint8Array(await pbkdf2Bits(password, ID_SALT, 128));
    const hex = [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('');
    return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

// ---------------------------------------------------------
// Derivar llave desde password (PBKDF2). Misma contraseña => misma llave.
// ---------------------------------------------------------
export async function deriveKeyFromPassword(password) {
    const raw = await pbkdf2Bits(password, ENC_SALT, KEY_LENGTH);
    _cryptoKey = await crypto.subtle.importKey('raw', raw, { name: ALGO }, false, ['encrypt', 'decrypt']);
    await persistKey(_cryptoKey);
    return _cryptoKey;
}

// ---------------------------------------------------------
// Abrir la bóveda: llave + vault id (se usa como device_id)
// ---------------------------------------------------------
export async function unlockVault(password) {
    const [key, vaultId] = await Promise.all([deriveKeyFromPassword(password), deriveVaultId(password)]);
    localStorage.setItem('mqa_device_id', vaultId);
    return { key, vaultId };
}

// ---------------------------------------------------------
// Recuperar la llave activa (memoria -> IndexedDB)
// ---------------------------------------------------------
export async function initCrypto() {
    if (_cryptoKey) return _cryptoKey;
    _cryptoKey = await loadPersistedKey();
    if (!_cryptoKey) throw new Error('CRYPTO_REQUIRED');
    return _cryptoKey;
}

export async function hasVaultKey() {
    try { await initCrypto(); return true; } catch { return false; }
}

// ---------------------------------------------------------
// Encriptar texto -> base64
// ---------------------------------------------------------
export async function encrypt(plaintext) {
    const key = await initCrypto();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const encoded = new TextEncoder().encode(plaintext);

    const ciphertext = await crypto.subtle.encrypt({ name: ALGO, iv }, key, encoded);

    const combined = new Uint8Array(iv.length + ciphertext.byteLength);
    combined.set(iv);
    combined.set(new Uint8Array(ciphertext), iv.length);

    let bin = '';
    for (const b of combined) bin += String.fromCharCode(b);
    return btoa(bin);
}

// ---------------------------------------------------------
// Desencriptar base64 -> texto
// ---------------------------------------------------------
export async function decrypt(base64) {
    try {
        const key = await initCrypto();
        const combined = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
        const iv = combined.slice(0, 12);
        const ciphertext = combined.slice(12);

        const decrypted = await crypto.subtle.decrypt({ name: ALGO, iv }, key, ciphertext);
        return new TextDecoder().decode(decrypted);
    } catch (e) {
        console.warn('MQA: Error desencriptando - dato corrupto o llave incorrecta');
        return null;
    }
}
