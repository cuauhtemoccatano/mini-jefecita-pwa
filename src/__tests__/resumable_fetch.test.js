import { describe, it, expect, beforeEach } from 'vitest';
import { createResumableFetch, fileKey, totalFromContentRange, partCount } from '../js/resumable_fetch';

// Cache Storage mínimo en memoria
function installCaches() {
  const stores = new Map();
  globalThis.caches = {
    async open(name) {
      if (!stores.has(name)) stores.set(name, new Map());
      const m = stores.get(name);
      return {
        match: async (k) => m.get(k)?.clone(),
        put: async (k, r) => { m.set(k, r); },
      };
    },
    async delete(name) { return stores.delete(name); },
  };
  return stores;
}

const MB = 1024 * 1024;
const FILE = new Uint8Array(20 * MB).map((_, i) => i % 251);
const URL_ = 'https://huggingface.co/x/y/resolve/main/onnx/model_q4.onnx_data';

function serverFetch({ failAfter = Infinity } = {}) {
  let calls = 0;
  const fn = async (_url, init) => {
    calls++;
    if (calls > failAfter) throw new TypeError('Load failed');
    const [, a, b] = /bytes=(\d+)-(\d+)/.exec(init.headers.Range);
    const start = +a, end = Math.min(+b, FILE.length - 1);
    return new Response(FILE.slice(start, end + 1), {
      status: 206,
      headers: { 'content-range': `bytes ${start}-${end}/${FILE.length}` },
    });
  };
  fn.calls = () => calls;
  return fn;
}

describe('resumable fetch', () => {
  beforeEach(() => installCaches());

  it('helpers', () => {
    expect(fileKey(URL_)).toBe('onnx/model_q4.onnx_data');
    expect(totalFromContentRange('bytes 0-1023/147005440')).toBe(147005440);
    expect(partCount(20 * MB, 8 * MB)).toBe(3);
  });

  it('arma el archivo completo por partes', async () => {
    const f = createResumableFetch(serverFetch());
    const res = await f(URL_);
    const buf = new Uint8Array(await res.arrayBuffer());
    expect(buf.length).toBe(FILE.length);
    expect(buf[12345678]).toBe(FILE[12345678]);
  });

  it('si se corta, al reintentar sólo baja lo que falta', async () => {
    // 1ª vez: baja 2 de 3 partes y luego la red falla siempre (con reintentos)
    const broken = serverFetch({ failAfter: 2 });
    await expect(createResumableFetch(broken, undefined, { retryDelay: 1 })(URL_)).rejects.toThrow();
    const again = serverFetch();
    const res = await createResumableFetch(again)(URL_);
    expect((await res.arrayBuffer()).byteLength).toBe(FILE.length);
    expect(again.calls()).toBe(1); // sólo la tercera parte
  }, 120000);

  it('archivos pequeños (json) pasan directo', async () => {
    let direct = 0;
    const f = createResumableFetch(async () => { direct++; return new Response('{}'); });
    await f('https://huggingface.co/x/y/resolve/main/config.json');
    expect(direct).toBe(1);
  });
});
