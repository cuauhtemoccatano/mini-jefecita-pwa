/**
 * src/js/device_profile.js
 * Elige modelo, precisión (dtype) y backend según el dispositivo.
 *
 * Reglas (medidas en navegador, dic 2026):
 *  · iPadOS se anuncia como "Macintosh" en Safari: se distingue por maxTouchPoints.
 *  · WebGPU existe en Safari 26 (iOS, iPadOS y macOS). Sin WebGPU se usa WASM.
 *  · Qwen 3.5 0.8B: el mejor español de los probados (dic 2026), q4f16 ≈ 585 MB y
 *    q4 ≈ 650 MB, ambos con texto correcto. Se usa en todo dispositivo con WebGPU.
 *    Necesita enable_thinking: false (lo pasa ai_worker.js).
 *  · Llama 1B: q4f16 si el adaptador soporta `shader-f16` (1.1 GB), si no q4 (1.7 GB).
 *    Responde bien pero en listas y es más lento; solo si se elige a mano (Mac, iPad).
 *  · Qwen 2.5 0.5B: SIEMPRE q4 (786 MB); en q4f16 genera texto sin sentido. Respaldo
 *    y opción sin WebGPU (WASM).
 *  · SmolLM2 135M y Qwen3 0.6B se descartaron: español pobre.
 *  · En iPhone nunca Llama 1B (memoria del proceso de Safari).
 */

export const MODELS = {
  LLAMA_1B: { id: 'onnx-community/Llama-3.2-1B-Instruct-ONNX', label: 'Llama 3.2 1B', f16Safe: true },
  QWEN_05B: { id: 'onnx-community/Qwen2.5-0.5B-Instruct', label: 'Qwen 2.5 0.5B', f16Safe: false },
  QWEN35_08B: { id: 'onnx-community/Qwen3.5-0.8B-ONNX', label: 'Qwen 3.5 0.8B', f16Safe: true },
};

// Nivel elegido manualmente en Ajustes -> modelo
const LEVEL_MODELS = {
  ULTRA: MODELS.LLAMA_1B,
  PRO: MODELS.QWEN35_08B,
  AVANZADO: MODELS.QWEN35_08B,
  ESENCIAL: MODELS.QWEN35_08B, // SmolLM2 se retiró: casi no habla español
};

export function detectDeviceType(ua = '', maxTouchPoints = 0) {
  if (/iPhone|iPod/i.test(ua)) return 'iphone';
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)) return 'ipad';
  if (/Macintosh/i.test(ua)) return 'mac';
  if (/Android|Mobile/i.test(ua)) return 'phone';
  return 'desktop';
}

function build(model, { webgpu, f16 }, deviceType) {
  const device = webgpu ? 'webgpu' : 'wasm';
  const dtype = webgpu && f16 && model.f16Safe ? 'q4f16' : 'q4';
  return { modelId: model.id, modelLabel: model.label, device, dtype, deviceType };
}

/**
 * Devuelve el perfil principal y una lista de candidatos en orden de preferencia
 * (el siguiente se usa si el anterior falla o hizo que Safari se cerrara al cargar).
 * @param {object} p
 * @param {string} p.deviceType  iphone | ipad | mac | phone | desktop
 * @param {string} p.level       AUTO | ULTRA | PRO | AVANZADO | ESENCIAL
 * @param {boolean} p.webgpu     hay adaptador WebGPU
 * @param {boolean} p.f16        el adaptador soporta shader-f16
 */
export function pickProfile({ deviceType, level = 'AUTO', webgpu = false, f16 = false }) {
  const gpu = { webgpu, f16 };
  const small = deviceType === 'iphone' || deviceType === 'phone';
  let order;

  if (level && level !== 'AUTO' && LEVEL_MODELS[level]) {
    let chosen = LEVEL_MODELS[level];
    // Protección de memoria: el 1B no cabe con holgura en un teléfono
    if (small && chosen === MODELS.LLAMA_1B) chosen = MODELS.QWEN35_08B;
    // Sin WebGPU, Qwen 3.5 en CPU es demasiado lento: se usa el 0.5B
    if (!webgpu && chosen !== MODELS.LLAMA_1B) chosen = MODELS.QWEN_05B;
    order = [chosen, MODELS.QWEN_05B];
  } else if (webgpu) {
    // Cualquier dispositivo con WebGPU (Safari 26 en iPhone, iPad y Mac). Si Safari se
    // cierra al cargar, la protección de useStore baja a Qwen 2.5 en el siguiente intento.
    order = [MODELS.QWEN35_08B, MODELS.QWEN_05B];
  } else {
    order = [MODELS.QWEN_05B];
  }

  const candidates = [...new Set(order)].map((m) => build(m, gpu, deviceType));
  return { ...candidates[0], candidates };
}

/** Sondea WebGPU en el hilo principal. */
export async function probeWebGPU() {
  try {
    if (typeof navigator === 'undefined' || !navigator.gpu) return { webgpu: false, f16: false };
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return { webgpu: false, f16: false };
    return { webgpu: true, f16: adapter.features?.has?.('shader-f16') || false };
  } catch {
    return { webgpu: false, f16: false };
  }
}
