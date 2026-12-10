import { describe, it, expect } from 'vitest';
import { generateKey, checkNewKey } from '../js/vault_key';
import { buildBackup, applyBackup } from '../js/backup';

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
