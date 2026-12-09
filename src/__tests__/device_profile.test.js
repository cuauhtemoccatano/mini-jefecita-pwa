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
  it('Mac con WebGPU y f16 → Llama 1B q4f16, con Qwen de respaldo', () => {
    const p = pickProfile({ deviceType: 'mac', webgpu: true, f16: true });
    expect(p).toMatchObject({ modelId: MODELS.LLAMA_1B.id, device: 'webgpu', dtype: 'q4f16' });
    expect(p.candidates.map((c) => c.modelId)).toEqual([MODELS.LLAMA_1B.id, MODELS.QWEN_05B.id]);
  });

  it('Mac sin f16 → Llama en q4', () => {
    expect(pickProfile({ deviceType: 'mac', webgpu: true, f16: false }).dtype).toBe('q4');
  });

  it('Mac sin WebGPU → Qwen 0.5B en WASM', () => {
    expect(pickProfile({ deviceType: 'mac', webgpu: false })).toMatchObject({ modelId: MODELS.QWEN_05B.id, device: 'wasm' });
  });

  it('iPad con WebGPU → Llama 1B con Qwen de respaldo; sin WebGPU → Qwen', () => {
    expect(pickProfile({ deviceType: 'ipad', webgpu: true, f16: true }).candidates.map((c) => c.modelId))
      .toEqual([MODELS.LLAMA_1B.id, MODELS.QWEN_05B.id]);
    expect(pickProfile({ deviceType: 'ipad', webgpu: false }).modelId).toBe(MODELS.QWEN_05B.id);
  });

  it('iPhone → siempre Qwen 0.5B', () => {
    expect(pickProfile({ deviceType: 'iphone', webgpu: true, f16: true }).modelId).toBe(MODELS.QWEN_05B.id);
    expect(pickProfile({ deviceType: 'iphone', webgpu: false }).modelId).toBe(MODELS.QWEN_05B.id);
  });

  it('Qwen nunca usa q4f16 (genera texto sin sentido)', () => {
    for (const deviceType of ['iphone', 'ipad', 'mac']) {
      for (const p of pickProfile({ deviceType, webgpu: true, f16: true }).candidates) {
        if (p.modelId === MODELS.QWEN_05B.id) expect(p.dtype).toBe('q4');
      }
    }
  });
});

describe('pickProfile (manual)', () => {
  it('ULTRA en iPhone baja a Qwen 0.5B para no agotar memoria', () => {
    expect(pickProfile({ deviceType: 'iphone', level: 'ULTRA', webgpu: true }).modelId).toBe(MODELS.QWEN_05B.id);
  });
  it('ESENCIAL (nivel retirado) cae en Qwen, nunca en SmolLM2', () => {
    expect(pickProfile({ deviceType: 'mac', level: 'ESENCIAL', webgpu: true }).modelId).toBe(MODELS.QWEN_05B.id);
  });
});
