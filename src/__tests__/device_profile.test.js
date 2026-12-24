import { describe, it, expect } from 'vitest';
import { detectDeviceType, pickProfile, rateModels, resolveChoice, memoryBudgetMB, MODELS } from '../js/device_profile';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
};
const GPU = { webgpu: true, f16: true };
const ids = (p) => p.candidates.map((c) => c.modelKey);

describe('detectDeviceType', () => {
  it('distingue iPhone, iPad (UA de Mac con touch) y Mac', () => {
    expect(detectDeviceType(UA.iphone, 5)).toBe('iphone');
    expect(detectDeviceType(UA.ipad, 5)).toBe('ipad');
    expect(detectDeviceType(UA.ipad, 0)).toBe('mac');
  });
});

describe('elección automática', () => {
  it('iPhone → Qwen 3.5 0.8B (nunca un modelo de 1 GB o más)', () => {
    const p = pickProfile({ deviceType: 'iphone', ...GPU });
    expect(p.modelKey).toBe('QWEN35_08B');
    expect(p.dtype).toBe('q4f16');
    for (const c of p.candidates) expect(MODELS[c.modelKey].memMB).toBeLessThanOrEqual(900);
  });

  it('iPad y Mac → Gemma 3 1B, con respaldos más ligeros', () => {
    expect(pickProfile({ deviceType: 'ipad', ...GPU }).modelKey).toBe('GEMMA3_1B');
    const mac = pickProfile({ deviceType: 'mac', ...GPU });
    expect(mac.modelKey).toBe('GEMMA3_1B');
    expect(ids(mac)).toContain('QWEN35_08B');
  });

  it('sin WebGPU → Qwen 2.5 0.5B en WASM', () => {
    const p = pickProfile({ deviceType: 'mac', webgpu: false });
    expect(p).toMatchObject({ modelKey: 'QWEN_05B', device: 'wasm', dtype: 'q8' });
  });

  it('Qwen 2.5 nunca usa q4f16', () => {
    for (const deviceType of ['iphone', 'ipad', 'mac']) {
      for (const c of pickProfile({ deviceType, ...GPU }).candidates) {
        if (c.modelKey === 'QWEN_05B') expect(c.dtype).toBe('q4');
      }
    }
  });

  it('poca RAM (Chrome) o GPU modesta → baja a modelos ligeros', () => {
    expect(pickProfile({ deviceType: 'desktop', deviceMemoryGB: 2, ...GPU }).modelKey).toBe('QWEN_05B');
    expect(pickProfile({ deviceType: 'mac', maxBufferMB: 256, ...GPU }).modelKey).toBe('QWEN35_08B');
    expect(memoryBudgetMB({ deviceType: 'mac', deviceMemoryGB: 8 })).toBe(2400);
  });

  it('sin espacio para descargar → no lo elige; si ya está descargado, sí', () => {
    const r = rateModels({ deviceType: 'mac', ...GPU, freeStorageMB: 800 });
    expect(r.find((x) => x.model.key === 'GEMMA3_1B')).toMatchObject({ fits: false, reason: 'No hay espacio suficiente' });
    expect(pickProfile({ deviceType: 'mac', ...GPU, freeStorageMB: 800 }).modelKey).toBe('QWEN35_08B');
    expect(pickProfile({ deviceType: 'mac', ...GPU, freeStorageMB: 100, cachedIds: [MODELS.LFM2_12B.id] }).modelKey).toBe('LFM2_12B');
  });

  it('un modelo medido como lento (o que cerró la app) se evita', () => {
    const speeds = { [MODELS.GEMMA3_1B.id]: 2, [MODELS.LFM2_12B.id]: 0 };
    expect(pickProfile({ deviceType: 'mac', ...GPU, speeds }).modelKey).toBe('QWEN35_08B');
  });
});

describe('elección manual', () => {
  it('se respeta si cabe; si no, cae en la automática', () => {
    expect(pickProfile({ deviceType: 'mac', level: 'LLAMA_1B', ...GPU }).modelKey).toBe('LLAMA_1B');
    expect(pickProfile({ deviceType: 'iphone', level: 'LLAMA_1B', ...GPU }).modelKey).toBe('QWEN35_08B');
  });
  it('niveles antiguos se traducen', () => {
    expect(resolveChoice('ULTRA')).toBe('LLAMA_1B');
    expect(resolveChoice('ESENCIAL')).toBe('QWEN35_08B');
    expect(resolveChoice('???')).toBe('AUTO');
  });
});

describe('memoria sin GPU', () => {
  it('sin GPU usa la versión q8 (512 MB) de Qwen 2.5', () => {
    const p = pickProfile({ deviceType: 'iphone', webgpu: false });
    expect(p.modelKey).toBe('QWEN_05B');
    expect(p.dtype).toBe('q8');
  });
  it('no vuelve a cargar una variante que cerró la app', () => {
    const crashed = [`${MODELS.QWEN_05B.id}|q8`];
    const p = pickProfile({ deviceType: 'iphone', webgpu: false, crashed });
    expect(p.candidates).toHaveLength(0);
    const q4 = pickProfile({ deviceType: 'iphone', webgpu: false, crashed: [`${MODELS.QWEN_05B.id}|q4`] });
    expect(q4.dtype).toBe('q8');
  });
});
