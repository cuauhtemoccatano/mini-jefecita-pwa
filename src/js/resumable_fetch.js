/**
 * Descarga reanudable de los pesos del modelo.
 *
 * Safari (iPhone/iPad) congela la página cuando la app pasa a segundo plano y la
 * descarga de cientos de MB se corta. Con esto cada archivo grande se baja en
 * partes (peticiones Range) que se guardan en Cache Storage: si algo se corta,
 * al volver se reintenta y se continúa desde la última parte guardada.
 *
 * Se usa como `env.fetch` de Transformers.js dentro del worker.
 */

export const PARTS_CACHE = 'mqa-model-parts';
const CHUNK = 8 * 1024 * 1024; // 8 MB por parte
const RETRIES = 6;

const BIG_FILE = /\.onnx(_data)?(\?|$)/;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 'onnx/model_q4.onnx' a partir de .../resolve/main/onnx/model_q4.onnx */
export function fileKey(url) {
  const m = /\/resolve\/[^/]+\/(.+?)(\?|$)/.exec(url);
  return m ? m[1] : url.split('/').pop();
}

/** Total de bytes a partir de "bytes 0-1023/147005440". */
export function totalFromContentRange(value) {
  const m = /\/(\d+)\s*$/.exec(value || '');
  return m ? parseInt(m[1], 10) : null;
}

export function partCount(total, chunk = CHUNK) {
  return Math.ceil(total / chunk);
}

async function fetchPart(baseFetch, url, start, end, baseDelay = 1000) {
  let lastError;
  for (let attempt = 0; attempt < RETRIES; attempt++) {
    try {
      const res = await baseFetch(url, { headers: { Range: `bytes=${start}-${end}` }, cache: 'no-store' });
      if (res.status !== 206) throw new Error(`Range no soportado (HTTP ${res.status})`);
      const blob = await res.blob();
      if (blob.size !== end - start + 1) throw new Error('Parte incompleta');
      return { blob, total: totalFromContentRange(res.headers.get('content-range')) };
    } catch (err) {
      lastError = err;
      // Espera creciente: da tiempo a que vuelva la red o a que la app regrese al frente
      if (attempt < RETRIES - 1) await sleep(Math.min(baseDelay * 2 ** attempt, 15000));
    }
  }
  // Marca: es un corte de red, no un problema del modelo (el worker lo usa para pausar)
  if (lastError && typeof lastError === 'object') lastError.mqaNetwork = true;
  throw lastError;
}

/**
 * @param {typeof fetch} baseFetch
 * @param {(file: string, loaded: number, total: number) => void} onProgress
 * @param {{ retryDelay?: number }} [opts]
 */
export function createResumableFetch(baseFetch, onProgress = () => {}, { retryDelay = 1000 } = {}) {
  return async function resumableFetch(input, init) {
    const url = typeof input === 'string' ? input : input?.url ?? String(input);
    if (!BIG_FILE.test(url) || typeof caches === 'undefined') return baseFetch(input, init);

    const cache = await caches.open(PARTS_CACHE);
    const file = fileKey(url);
    // Query y no '#': Cache Storage ignora el fragmento al buscar
    const keyFor = (i) => `${url}${url.includes('?') ? '&' : '?'}mqa-part=${i}`;

    // La primera parte también dice el tamaño total
    let first = await cache.match(keyFor(0));
    let total = first ? parseInt(first.headers.get('x-total') || '0', 10) : 0;
    if (!first || !total) {
      let part;
      try {
        part = await fetchPart(baseFetch, url, 0, CHUNK - 1, retryDelay);
      } catch {
        return baseFetch(input, init); // sin Range: descarga normal
      }
      total = part.total;
      if (!total) return baseFetch(input, init);
      // Archivo más chico que una parte: la respuesta ya es el archivo completo
      first = new Response(part.blob, { headers: { 'x-total': String(total) } });
      await cache.put(keyFor(0), first.clone());
    }

    const count = partCount(total);
    // 1) Asegurar que todas las partes estén guardadas (sólo se bajan las que faltan)
    let loaded = 0;
    for (let i = 0; i < count; i++) {
      const start = i * CHUNK;
      const size = Math.min(total, start + CHUNK) - start;
      const have = i === 0 || (await cache.match(keyFor(i)));
      if (!have) {
        const { blob } = await fetchPart(baseFetch, url, start, start + size - 1, retryDelay);
        await cache.put(keyFor(i), new Response(blob, { headers: { 'x-total': String(total) } }));
      }
      loaded += size;
      onProgress(file, loaded, total);
    }

    // 2) Entregar el archivo como flujo, parte por parte. Antes se unían todas en un solo
    //    Blob de cientos de MB y Safari en iPhone fallaba al leerlo ("Blob loading failed").
    let i = 0;
    const body = new ReadableStream({
      async pull(controller) {
        if (i >= count) { controller.close(); return; }
        const res = i === 0 ? first.clone() : await cache.match(keyFor(i));
        if (!res) { controller.error(new Error('Parte incompleta')); return; }
        controller.enqueue(new Uint8Array(await res.arrayBuffer()));
        i++;
      },
    });
    return new Response(body, {
      status: 200,
      headers: { 'content-length': String(total), 'content-type': 'application/octet-stream' },
    });
  };
}

/** Borra las partes cuando el modelo ya quedó guardado completo. */
export async function clearModelParts() {
  try { await caches.delete(PARTS_CACHE); } catch { /* sin Cache Storage */ }
}
