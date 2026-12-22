import { describe, it, expect } from 'vitest';
import { frameHeight } from '../js/viewport_fix';

const base = { standalone: true, ios: true, screenW: 430, screenH: 932, portrait: true };
describe('altura del marco en la PWA de iOS', () => {
  it('cubre la franja de abajo del bug de WebKit', () => {
    expect(frameHeight({ ...base, innerHeight: 870 })).toBe(932);
  });
  it('no cambia nada si ya ocupa toda la pantalla, en Safari normal o con teclado', () => {
    expect(frameHeight({ ...base, innerHeight: 932 })).toBe(null);
    expect(frameHeight({ ...base, standalone: false, innerHeight: 870 })).toBe(null);
    expect(frameHeight({ ...base, innerHeight: 500 })).toBe(null);
  });
  it('usa el lado corto en horizontal', () => {
    expect(frameHeight({ ...base, portrait: false, innerHeight: 400 })).toBe(430);
  });
});
