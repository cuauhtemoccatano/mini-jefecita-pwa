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

import { retryDue } from '../js/store/useStore';
describe('reintento automático de la IA', () => {
  const min = 60 * 1000;
  it('espera cada vez más', () => {
    expect(retryDue(null)).toBe(true);
    expect(retryDue({ n: 1, at: 0 }, 20 * min)).toBe(false);
    expect(retryDue({ n: 1, at: 0 }, 30 * min)).toBe(true);
    expect(retryDue({ n: 2, at: 0 }, 60 * min)).toBe(false);
    expect(retryDue({ n: 9, at: 0 }, 1000 * min)).toBe(false);
    expect(retryDue({ n: 9, at: 0 }, 1440 * min)).toBe(true);
  });
});
