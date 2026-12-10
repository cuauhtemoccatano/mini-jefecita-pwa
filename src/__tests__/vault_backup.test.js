import { describe, it, expect } from 'vitest';
import { generateKey, checkNewKey } from '../js/vault_key';
import { buildBackup, applyBackup, encryptBackup, decryptBackup, isEncryptedBackup } from '../js/backup';
import { diaryForPrompt, filterDiaryMemories, diaryOpen } from '../js/diary';

function memStorage(init = {}) {
  const m = new Map(Object.entries(init));
  return { getItem: (k) => (m.has(k) ? m.get(k) : null), setItem: (k, v) => m.set(k, String(v)), _m: m };
}

describe('llave maestra', () => {
  it('genera llaves distintas de 5 palabras y un número', () => {
    const a = generateKey(), b = generateKey();
    expect(a).toMatch(/^([a-z]+-){5}\d{2}$/);
    expect(a).not.toBe(b);
    expect(checkNewKey(a)).toBe('');
  });
  it('rechaza llaves cortas o comunes', () => {
    expect(checkNewKey('1234')).not.toBe('');
    expect(checkNewKey('12345678')).not.toBe('');
    expect(checkNewKey('aaaaaaaaaa')).not.toBe('');
    expect(checkNewKey('password123')).not.toBe('');
    expect(checkNewKey('mi perro toby come pan')).toBe('');
  });
});

describe('respaldo', () => {
  it('ida y vuelta conserva datos y diario', () => {
    const src = memStorage({
      'mini-jefecita-storage': JSON.stringify({ state: { userData: { name: 'Cuau', facts: [{ id: 1, text: 'Su hermana se llama Ana' }] }, healthData: { steps: 10 } }, version: 0 }),
      mqa_journal_entries: JSON.stringify([{ text: 'hola' }]),
    });
    const backup = buildBackup(src, '4.3.1');
    const dst = memStorage();
    applyBackup(JSON.parse(JSON.stringify(backup)), dst);
    const st = JSON.parse(dst.getItem('mini-jefecita-storage')).state;
    expect(st.userData.facts[0].text).toBe('Su hermana se llama Ana');
    expect(st.userData.onboarded).toBe(true);
    expect(JSON.parse(dst.getItem('mqa_journal_entries'))).toEqual([{ text: 'hola' }]);
  });
  it('rechaza archivos ajenos', () => {
    expect(() => applyBackup({ foo: 1 }, memStorage())).toThrow('no es un respaldo');
  });
});

describe('respaldo cifrado', () => {
  it('cifra, no deja texto legible y descifra con la contraseña', async () => {
    const backup = { format: 'mini-jefecita-respaldo', userData: { name: 'Cuau' }, local: { mqa_journal_entries: [{ text: 'secreto' }] } };
    const enc = await encryptBackup(backup, 'luna-cobre-pino');
    expect(isEncryptedBackup(enc)).toBe(true);
    expect(JSON.stringify(enc)).not.toContain('secreto');
    expect(await decryptBackup(enc, 'luna-cobre-pino')).toEqual(backup);
    await expect(decryptBackup(enc, 'otra')).rejects.toThrow('no es correcta');
  });
});

describe('diario y chat', () => {
  it('no deja pasar memorias del diario si está cerrado', () => {
    const mems = [{ type: 'journal', content: 'x' }, { type: 'chat', content: 'y' }];
    expect(filterDiaryMemories(mems, false)).toEqual([{ type: 'chat', content: 'y' }]);
    expect(filterDiaryMemories(mems, true)).toHaveLength(2);
  });
  it('el permiso vence', () => {
    expect(diaryOpen(1000, 999)).toBe(true);
    expect(diaryOpen(1000, 1001)).toBe(false);
  });
  it('arma el contexto con las últimas entradas', () => {
    const entries = Array.from({ length: 8 }, (_, i) => ({ text: `entrada ${i}`, date: new Date(2026, 11, i + 1).toISOString() }));
    const p = diaryForPrompt(entries);
    expect(p).toContain('entrada 7');
    expect(p).not.toContain('entrada 2');
    expect(diaryForPrompt([])).toBe('');
  });
});
