import { pipeline, env, TextStreamer } from '@huggingface/transformers';
import { createResumableFetch, clearModelParts } from './js/resumable_fetch.js';

/**
 * Mini Jefecita - Neural Web Worker (ai_worker.js)
 *
 * Mensajes de entrada:
 *   { type: 'init', data: { candidates: [{ modelId, device, dtype }, ...] } }
 *   { type: 'generate', data: { messages, settings } }   messages = [{ role, content }]
 *
 * Mensajes de salida:
 *   loading { modelId, device, dtype } · progress { progress (0-100), loadedMB, totalMB }
 *   ready { modelId, device, dtype }
 *   chunk (texto acumulado) · complete (texto final) · error { message, context }
 */
let generator = null;
let busy = false;

env.allowLocalModels = false;
env.useBrowserCache = true;

// Progreso total agregado de todos los archivos del modelo
const files = new Map();
let lastProgress = -1;
function reportProgress(p) {
  if (p.status === 'progress' && p.file) {
    track(p.file, p.loaded || 0, p.total || 0);
  } else if (p.status === 'done' && p.file && files.has(p.file)) {
    const f = files.get(p.file);
    track(p.file, f.total, f.total);
  }
}

// Las descargas grandes van por partes y se reanudan si Safari las corta
env.fetch = createResumableFetch(self.fetch.bind(self), (file, loaded, total) => track(file, loaded, total));

function track(file, fileLoaded, fileTotal) {
  const prev = files.get(file);
  // Nunca retroceder: la lectura final del archivo ya armado vuelve a contar desde 0
  if (prev && prev.total === fileTotal && fileLoaded < prev.loaded) return;
  files.set(file, { loaded: fileLoaded, total: fileTotal });
  let loaded = 0, total = 0;
  for (const f of files.values()) { loaded += f.loaded; total += f.total; }
  const progress = total ? Math.min(99, Math.round((loaded / total) * 100)) : 0;
  // Un mensaje por punto porcentual: evita miles de re-renders durante la descarga
  if (progress === lastProgress) return;
  lastProgress = progress;
  self.postMessage({ type: 'progress', data: { progress, loadedMB: Math.round(loaded / 1e6), totalMB: Math.round(total / 1e6) } });
}

// Sólo es "pausa" si falló la descarga. Antes cualquier TypeError contaba como corte de
// red, y un error al preparar el modelo se mostraba como "Descarga en pausa" en bucle.
function isNetworkError(err) {
  if (lastProgress >= 99) return false; // ya estaba descargado: el error es de la preparación
  return !!err?.mqaNetwork || /load failed|failed to fetch|network ?error|networkerror|parte incompleta|HTTP 5\d\d/i.test(err?.message || '');
}

async function load(modelId, device, dtype) {
  files.clear();
  lastProgress = -1;
  return pipeline('text-generation', modelId, { device, dtype, progress_callback: reportProgress });
}

self.onmessage = async (e) => {
  const { type, data } = e.data;

  try {
    if (type === 'init') {
      if (generator) {
        self.postMessage({ type: 'ready', data: { reused: true } });
        return;
      }
      // Candidatos en orden de preferencia; por cada uno, si WebGPU falla se reintenta en WASM
      const attempts = [];
      for (const c of data.candidates || [data]) {
        attempts.push(c);
        // Sólo los modelos probados sin GPU (los demás pueden agotar la memoria en CPU)
        if (c.device === 'webgpu' && c.wasmDtype) attempts.push({ ...c, device: 'wasm', dtype: c.wasmDtype });
      }

      let lastErr;
      for (const { modelId, device, dtype } of attempts) {
        try {
          console.log(`🧠 Worker: cargando ${modelId} [${device}/${dtype}]`);
          self.postMessage({ type: 'loading', data: { modelId, device, dtype } });
          generator = await load(modelId, device, dtype);
          self.postMessage({ type: 'ready', data: { modelId, device, dtype } });
          clearModelParts(); // el modelo ya quedó completo en transformers-cache
          return;
        } catch (err) {
          lastErr = err;
          console.warn(`🧠 Worker: falló ${modelId} [${device}/${dtype}]:`, err.message);
          self.postMessage({ type: 'log', data: `Falló ${modelId} [${device}/${dtype}]: ${String(err?.message || err).slice(0, 160)}` });
          // Un corte de red (p. ej. la app pasó a segundo plano) no es culpa del modelo:
          // no se salta a otro; se avisa para reanudar la misma descarga al volver.
          if (isNetworkError(err)) {
            self.postMessage({ type: 'error', data: { message: err.message, context: 'init', retryable: true } });
            return;
          }
        }
      }
      throw lastErr || new Error('Sin modelos disponibles');
    }

    if (type === 'generate') {
      if (!generator) throw new Error('Cerebro no inicializado.');
      if (busy) throw new Error('BUSY');
      busy = true;

      const { messages, settings = {} } = data;
      let accumulated = '';
      let tokens = 0, firstAt = 0;

      const streamer = new TextStreamer(generator.tokenizer, {
        skip_prompt: true,
        skip_special_tokens: true,
        callback_function: (text) => {
          tokens++;
          if (!firstAt) firstAt = performance.now();
          accumulated += text;
          self.postMessage({ type: 'chunk', data: accumulated });
        },
      });

      try {
        // Con un arreglo de mensajes, Transformers.js aplica la plantilla de chat
        // propia de cada modelo (Qwen, Gemma, LFM2, Llama): no se arma el prompt a mano.
        await generator(messages, {
          max_new_tokens: 256,
          do_sample: true,
          temperature: 0.7,
          top_p: 0.9,
          repetition_penalty: 1.1,
          // Qwen 3.x piensa en voz alta (<think>) si no se le pide lo contrario;
          // las plantillas de otros modelos ignoran esta variable.
          tokenizer_encode_kwargs: { enable_thinking: false },
          ...settings,
          streamer,
        });
      } finally {
        busy = false;
      }

      // Velocidad real en este dispositivo (sin contar la lectura del prompt)
      const secs = (performance.now() - firstAt) / 1000;
      if (tokens >= 12 && secs > 0) self.postMessage({ type: 'stats', data: { tps: tokens / secs } });
      self.postMessage({ type: 'complete', data: accumulated.trim() });
    }
  } catch (err) {
    console.error('💥 Worker Error:', err);
    self.postMessage({ type: 'error', data: { message: err.message, context: type } });
  }
};
