/**
 * src/js/device_profile.js
 * Catálogo de modelos y elección del mejor para cada dispositivo.
 *
 * Pruebas en navegador (WebGPU, dic 2026) con las mismas preguntas en español:
 *  · Qwen 3.5 0.8B   ≈ 585 MB  cálido y coherente; el mejor equilibrio en iPhone.
 *  · LFM2 1.2B       ≈ 760 MB  bien y el más rápido (≈ 1 s por respuesta).
 *  · Gemma 3 1B      ≈ 785 MB  cálido, natural, rápido.
 *  · Llama 3.2 1B    ≈ 1.1 GB  bien pero tiende a listas y es más lento.
 *  · Qwen 2.5 0.5B   ≈ 790 MB  flojo; SIEMPRE q4 (en q4f16 genera basura). Única
 *                              opción práctica sin WebGPU (WASM).
 *  · Descartados: SmolLM2 135M y Qwen3 0.6B (español pobre), Qwen 3.5 2B (1.4 GB y
 *    no mejora al 0.8B).
 *
 * Qué se mide para elegir (Safari no expone la RAM):
 *  · tipo de dispositivo (iPadOS se anuncia como "Macintosh": se distingue por touch),
 *  · WebGPU, shader-f16 y el límite de búfer del adaptador (indicador de GPU modesta),
 *  · navigator.deviceMemory donde existe (Chrome),
 *  · almacenamiento libre (navigator.storage.estimate),
 *  · velocidad real medida en el propio dispositivo (tokens/s, la guarda useStore).
 */

const MB = 1e6;

export const MODELS = {
  QWEN_05B: {
    key: 'QWEN_05B', id: 'onnx-community/Qwen2.5-0.5B-Instruct', label: 'Qwen 2.5 0.5B',
    // Sin GPU se usa q8 (512 MB): la q4 pesa 786 MB porque deja sin comprimir la tabla
    // de palabras, y en iPhone hacía que Safari cerrara la app por memoria al prepararla.
    f16Safe: false, wasmDtype: 'q8', sizeMB: { q4f16: 786, q4: 786, q8: 512 }, memMB: 900, rank: 1,
    blurb: 'La más básica. Funciona aunque tu equipo no tenga GPU compatible.',
  },
  QWEN35_08B: {
    key: 'QWEN35_08B', id: 'onnx-community/Qwen3.5-0.8B-ONNX', label: 'Qwen 3.5 0.8B',
    f16Safe: true, sizeMB: { q4f16: 585, q4: 650 }, memMB: 800, rank: 3,
    blurb: 'Ligera y con buen español. La mejor para iPhone.',
  },
  LFM2_12B: {
    key: 'LFM2_12B', id: 'onnx-community/LFM2-1.2B-ONNX', label: 'LFM2 1.2B',
    f16Safe: true, sizeMB: { q4f16: 764, q4: 853 }, memMB: 1100, rank: 4,
    blurb: 'La más rápida para responder. Buen español.',
  },
  GEMMA3_1B: {
    key: 'GEMMA3_1B', id: 'onnx-community/gemma-3-1b-it-ONNX-GQA', label: 'Gemma 3 1B',
    f16Safe: true, sizeMB: { q4f16: 784, q4: 880 }, memMB: 1100, rank: 5,
    blurb: 'Cálida y natural para conversar.',
  },
  LLAMA_1B: {
    key: 'LLAMA_1B', id: 'onnx-community/Llama-3.2-1B-Instruct-ONNX', label: 'Llama 3.2 1B',
    f16Safe: true, sizeMB: { q4f16: 1100, q4: 1700 }, memMB: 1600, rank: 2,
    blurb: 'Más pesada y más lenta. Responde en listas a menudo.',
  },
};

/** Orden en que se muestran en Ajustes. */
export const MODEL_LIST = [MODELS.QWEN35_08B, MODELS.LFM2_12B, MODELS.GEMMA3_1B, MODELS.LLAMA_1B, MODELS.QWEN_05B];

/** Niveles de versiones anteriores → modelo. */
const LEGACY = { ULTRA: 'LLAMA_1B', PRO: 'QWEN35_08B', AVANZADO: 'QWEN35_08B', ESENCIAL: 'QWEN35_08B' };
export function resolveChoice(choice) {
  if (!choice || choice === 'AUTO') return 'AUTO';
  if (MODELS[choice]) return choice;
  return LEGACY[choice] || 'AUTO';
}

export function detectDeviceType(ua = '', maxTouchPoints = 0) {
  if (/iPhone|iPod/i.test(ua)) return 'iphone';
  if (/iPad/i.test(ua) || (/Macintosh/i.test(ua) && maxTouchPoints > 1)) return 'ipad';
  if (/Macintosh/i.test(ua)) return 'mac';
  if (/Android|Mobile/i.test(ua)) return 'phone';
  return 'desktop';
}

export function dtypeFor(model, { webgpu, f16 }) {
  if (!webgpu && model.wasmDtype) return model.wasmDtype;
  return webgpu && f16 && model.f16Safe ? 'q4f16' : 'q4';
}

/** Clave de una variante concreta (modelo + compresión) para anotar si cerró la app. */
export const variantKey = (modelId, dtype) => `${modelId}|${dtype}`;

/**
 * Memoria que se le puede dar al modelo sin que el sistema cierre la app (MB).
 * Conservador en iPhone: Safari mata la pestaña por memoria sin avisar.
 */
export function memoryBudgetMB({ deviceType, deviceMemoryGB, maxBufferMB }) {
  let budget = { iphone: 900, phone: 900, ipad: 1300, mac: 2400, desktop: 2000 }[deviceType] ?? 900;
  // Chrome/Edge dicen la RAM (redondeada y con tope de 8 GB)
  if (deviceMemoryGB) budget = Math.min(budget, deviceMemoryGB * 1024 * 0.3);
  // Un límite de búfer pequeño delata una GPU modesta
  if (maxBufferMB && maxBufferMB < 512) budget = Math.min(budget, 900);
  return Math.round(budget);
}

/**
 * Evalúa cada modelo para este dispositivo.
 * @returns {Array<{model, dtype, sizeMB, fits, reason, cached}>}
 */
export function rateModels(env) {
  const { webgpu = false, f16 = false, freeStorageMB = Infinity, cachedIds = [], crashed = [] } = env;
  const budget = memoryBudgetMB(env);
  return MODEL_LIST.map((model) => {
    const dtype = dtypeFor(model, { webgpu, f16 });
    const sizeMB = model.sizeMB[dtype];
    const cached = cachedIds.includes(model.id);
    let fits = true, reason = '';
    if (!webgpu && model !== MODELS.QWEN_05B) { fits = false; reason = 'Necesita una GPU compatible'; }
    else if (crashed.includes(variantKey(model.id, dtype))) { fits = false; reason = 'No cupo en la memoria de este dispositivo'; }
    else if (model.memMB > budget) { fits = false; reason = 'Necesita más memoria'; }
    else if (!cached && sizeMB + 150 > freeStorageMB) { fits = false; reason = 'No hay espacio suficiente'; }
    return { model, dtype, sizeMB, fits, reason, cached };
  });
}

/** Tokens por segundo por debajo de los cuales el modelo se siente lento. */
export const SLOW_TPS = 5;

/**
 * Devuelve el perfil principal y los candidatos en orden de preferencia (el siguiente
 * se usa si el anterior falla o hizo que Safari se cerrara al cargar).
 * @param {object} env
 * @param {string} env.deviceType       iphone | ipad | mac | phone | desktop
 * @param {string} [env.level]          AUTO o la clave de un modelo (o un nivel antiguo)
 * @param {boolean} env.webgpu
 * @param {boolean} env.f16
 * @param {number} [env.deviceMemoryGB]
 * @param {number} [env.maxBufferMB]
 * @param {number} [env.freeStorageMB]
 * @param {string[]} [env.cachedIds]    modelos ya descargados
 * @param {Object<string, number>} [env.speeds]  tokens/s medidos por id de modelo
 */
export function pickProfile(env) {
  const { deviceType, webgpu = false, f16 = false, speeds = {} } = env;
  const choice = resolveChoice(env.level);
  const rated = rateModels(env);
  const usable = rated.filter((r) => r.fits);
  const slow = (r) => speeds[r.model.id] !== undefined && speeds[r.model.id] < SLOW_TPS;

  const order = [];
  if (choice !== 'AUTO') {
    // Elegido a mano: se respeta salvo que no pueda correr aquí
    const picked = rated.find((r) => r.model.key === choice);
    if (picked?.fits) order.push(picked);
  }

  // Automático: el de mejor calidad que cabe y no resultó lento; un modelo ya
  // descargado gana entre los de calidad parecida (evita descargas nuevas).
  const ranked = usable
    .filter((r) => !slow(r))
    .sort((a, b) => (b.model.rank + (b.cached ? 0.5 : 0)) - (a.model.rank + (a.cached ? 0.5 : 0)));
  // En teléfonos no se elige solo uno de 1 GB o más aunque quepa: se prioriza que
  // la app cargue rápido y no la cierre el sistema.
  const small = deviceType === 'iphone' || deviceType === 'phone';
  order.push(...(small ? ranked.filter((r) => r.model.memMB <= 900) : ranked));

  // Respaldo: el más ligero que cabe y, al final, Qwen 2.5 (funciona en WASM)
  const lightest = [...usable].sort((a, b) => a.model.memMB - b.model.memMB)[0];
  if (lightest) order.push(lightest);
  const basic = rated.find((r) => r.model === MODELS.QWEN_05B);
  if (!basic.reason.startsWith('No cupo')) order.push(basic);

  const seen = new Set();
  const candidates = order
    .filter((r) => r && !seen.has(r.model.id) && seen.add(r.model.id))
    .slice(0, 3)
    .map((r) => ({
      modelId: r.model.id,
      modelKey: r.model.key,
      modelLabel: r.model.label,
      device: webgpu ? 'webgpu' : 'wasm',
      dtype: dtypeFor(r.model, { webgpu, f16 }),
      wasmDtype: r.model.wasmDtype,
      deviceType,
    }));
  return { ...candidates[0], candidates, rated };
}

/** Sondea WebGPU en el hilo principal. */
export async function probeWebGPU() {
  try {
    if (typeof navigator === 'undefined' || !navigator.gpu) return { webgpu: false, f16: false };
    const adapter = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' });
    if (!adapter) return { webgpu: false, f16: false };
    return {
      webgpu: true,
      f16: adapter.features?.has?.('shader-f16') || false,
      maxBufferMB: adapter.limits?.maxBufferSize ? Math.round(adapter.limits.maxBufferSize / MB) : undefined,
    };
  } catch {
    return { webgpu: false, f16: false };
  }
}

/** Espacio libre para la app y modelos ya descargados. */
export async function probeStorage() {
  const out = { freeStorageMB: Infinity, cachedIds: [] };
  try {
    const { quota = 0, usage = 0 } = (await navigator.storage?.estimate?.()) || {};
    if (quota) out.freeStorageMB = Math.round((quota - usage) / MB);
  } catch { /* sin estimate */ }
  try {
    const keys = await (await caches.open('transformers-cache')).keys();
    out.cachedIds = MODEL_LIST
      .filter((m) => keys.some((k) => k.url.includes(`/${m.id}/`) && /\.onnx(_data)?$/.test(k.url)))
      .map((m) => m.id);
  } catch { /* sin Cache Storage */ }
  return out;
}

/** Todo lo que se puede saber del dispositivo, en un solo objeto. */
export async function probeDevice() {
  const deviceType = detectDeviceType(navigator.userAgent, navigator.maxTouchPoints || 0);
  const [gpu, storage] = await Promise.all([probeWebGPU(), probeStorage()]);
  return { deviceType, deviceMemoryGB: navigator.deviceMemory, ...gpu, ...storage };
}
