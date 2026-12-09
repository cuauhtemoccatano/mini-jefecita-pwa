import { describe, it, expect } from 'vitest';
import { detectDeviceType, pickProfile, MODELS } from '../js/device_profile';

const UA = {
  iphone: 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1',
  // iPadOS se anuncia como Mac de escritorio
  ipad: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
  mac: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Safari/605.1.15',
};

describe('detectDeviceType', () => {
  it('distingue iPhone, iPad (UA de Mac con touch) y Mac', () => {
    expect(detectDeviceType(UA.iphone, 5)).toBe('iphone');
    expect(detectDeviceType(UA.ipad, 5)).toBe('ipad');
    expect(detectDeviceType(UA.mac, 0)).toBe('mac');
  });
});

describe('pickProfile (AUTO)', () => {
  const Q35 = MODELS.QWEN35_08B.id;
  const Q25 = MODELS.QWEN_05B.id;

  it('con WebGPU y f16 → Qwen 3.5 0.8B q4f16 en iPhone, iPad y Mac, con Qwen 2.5 de respaldo', () => {
    for (const deviceType of ['iphone', 'ipad', 'mac']) {
      const p = pickProfile({ deviceType, webgpu: true, f16: true });
      expect(p).toMatchObject({ modelId: Q35, device: 'webgpu', dtype: 'q4f16' });
      expect(p.candidates.map((c) => c.modelId)).toEqual([Q35, Q25]);
    }
  });

  it('sin f16 → Qwen 3.5 en q4', () => {
    expect(pickProfile({ deviceType: 'iphone', webgpu: true, f16: false })).toMatchObject({ modelId: Q35, dtype: 'q4' });
  });

  it('sin WebGPU → Qwen 2.5 0.5B en WASM', () => {
    for (const deviceType of ['iphone', 'ipad', 'mac']) {
      expect(pickProfile({ deviceType, webgpu: false })).toMatchObject({ modelId: Q25, device: 'wasm' });
    }
  });

  it('Qwen 2.5 nunca usa q4f16 (genera texto sin sentido)', () => {
    for (const deviceType of ['iphone', 'ipad', 'mac']) {
      for (const p of pickProfile({ deviceType, webgpu: true, f16: true }).candidates) {
        if (p.modelId === Q25) expect(p.dtype).toBe('q4');
      }
    }
  });
});

describe('pickProfile (manual)', () => {
  it('ULTRA en Mac → Llama 1B; en iPhone baja a Qwen 3.5 para no agotar memoria', () => {
    expect(pickProfile({ deviceType: 'mac', level: 'ULTRA', webgpu: true, f16: true }).modelId).toBe(MODELS.LLAMA_1B.id);
    expect(pickProfile({ deviceType: 'iphone', level: 'ULTRA', webgpu: true }).modelId).toBe(MODELS.QWEN35_08B.id);
  });
  it('ESENCIAL (nivel retirado) cae en Qwen 3.5, nunca en SmolLM2', () => {
    expect(pickProfile({ deviceType: 'mac', level: 'ESENCIAL', webgpu: true }).modelId).toBe(MODELS.QWEN35_08B.id);
  });
  it('PRO sin WebGPU usa Qwen 2.5 en WASM', () => {
    expect(pickProfile({ deviceType: 'iphone', level: 'PRO', webgpu: false })).toMatchObject({ modelId: MODELS.QWEN_05B.id, device: 'wasm' });
  });
});
