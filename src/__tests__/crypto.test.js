import { describe, it, expect, beforeEach, vi } from 'vitest';
import {
    encrypt,
    decrypt,
    deriveKeyFromPassword,
    deriveVaultId,
    unlockVault,
    initCrypto,
    resetCryptoInternal
} from '../js/crypto_engine';

describe('crypto_engine.js', () => {
    beforeEach(() => {
        localStorage.clear();
        resetCryptoInternal();
        vi.clearAllMocks();
        vi.spyOn(console, 'warn').mockImplementation(() => {});
    });

    it('deriva una llave AES no extraíble desde la contraseña', async () => {
        const key = await deriveKeyFromPassword('test-password');
        expect(key.type).toBe('secret');
        expect(key.extractable).toBe(false);
    });

    it('lanza CRYPTO_REQUIRED si no hay llave', async () => {
        await expect(initCrypto()).rejects.toThrow('CRYPTO_REQUIRED');
    });

    it('encripta y desencripta correctamente', async () => {
        await deriveKeyFromPassword('secure-password');
        const ciphertext = await encrypt('Hola, Jade!');
        expect(ciphertext).not.toBe('Hola, Jade!');
        expect(await decrypt(ciphertext)).toBe('Hola, Jade!');
    });

    it('recupera los datos en otro dispositivo con la misma contraseña', async () => {
        await deriveKeyFromPassword('mi-llave-maestra');
        const ciphertext = await encrypt('memoria privada');

        // Simula un dispositivo nuevo: sin llave en memoria
        resetCryptoInternal();
        await deriveKeyFromPassword('mi-llave-maestra');
        expect(await decrypt(ciphertext)).toBe('memoria privada');
    });

    it('no desencripta con una contraseña distinta', async () => {
        await deriveKeyFromPassword('correcta');
        const ciphertext = await encrypt('secreto');
        resetCryptoInternal();
        await deriveKeyFromPassword('incorrecta');
        expect(await decrypt(ciphertext)).toBeNull();
    });

    it('el vault id es determinista y con formato UUID', async () => {
        const a = await deriveVaultId('llave');
        const b = await deriveVaultId('llave');
        const c = await deriveVaultId('otra');
        expect(a).toBe(b);
        expect(a).not.toBe(c);
        expect(a).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/);
    });

    it('unlockVault fija el device_id al vault id', async () => {
        const { vaultId } = await unlockVault('llave');
        expect(localStorage.getItem('mqa_device_id')).toBe(vaultId);
    });

    it('devuelve null con datos corruptos', async () => {
        await deriveKeyFromPassword('password');
        expect(await decrypt('invalid-base64-data!')).toBeNull();
    });
});
