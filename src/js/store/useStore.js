import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { pickProfile, probeDevice, variantKey } from '../device_profile.js';
import { mergeFacts } from '../memory.js';

const MAX_CHAT_HISTORY = 60; // mensajes guardados en el dispositivo

const DEFAULT_USER = {
  name: "Viajero",
  jadeName: "Jade",
  auraColor: "#00C4B4",
  auraPreset: "jade",
  brain: "AUTO",
  streak: 0,
  remindersCount: 0,
  chatHistory: [],
  dailyNote: null, // { day, part, text } frase de la IA para Inicio, una por momento del día
  facts: [], // memoria: [{ id, text, at }] cosas que la IA sabe del usuario (ver js/memory.js)
  onboarded: false,
};

const DEFAULT_HEALTH = {
  steps: 0,
  energy: 0,
  hrv: 50,
  heartRate: 70,
  sleep: 8,
  cycleDay: null,
  syncedAt: null, // sin fecha = nunca llegaron datos reales (no se muestran)
};

const LEGACY_KEYS = ['user_settings', 'health_data'];
const AI_LOADING_KEY = 'mqa_ai_loading'; // modelo cuya carga está en curso
export const DIARY_ACCESS_MS = 15 * 60 * 1000;
// Lo que la app aprende de este dispositivo al intentar cargar la IA (Safari no dice
// el modelo de iPhone ni su RAM: se detecta por lo que pasa al cargar).
export const GPU_FAILED_KEY = 'mqa_webgpu_failed';   // la GPU se trabó o cerró la app al preparar
export const AI_UNAVAILABLE_KEY = 'mqa_ai_unavailable'; // tampoco funcionó sin GPU
const AI_PROBE_V = 'mqa_ai_probe_v2';
// Preparar el modelo ya descargado no debería tardar más (sin GPU, en CPU, es más lento)
export const PREP_TIMEOUT_MS = 90 * 1000;
const PREP_TIMEOUT_WASM_MS = 240 * 1000;
let prepTimer = null;
const clearPrepTimer = () => { clearTimeout(prepTimer); prepTimer = null; };

/** Registra que la preparación falló con este modelo y modo (GPU o no). */
function recordLoadFailure(modelId, device) {
  localStorage.setItem(AI_FAIL_VERSION_KEY, __APP_VERSION__);
  if (device === 'webgpu') localStorage.setItem(GPU_FAILED_KEY, '1');
  else {
    const speeds = loadSpeeds();
    speeds[modelId] = 0;
    localStorage.setItem(SPEEDS_KEY, JSON.stringify(speeds));
    localStorage.setItem(AI_UNAVAILABLE_KEY, '1');
    // El primer fallo también espera: sin esto se reintentaba al instante y, si el
    // fallo era que Safari cerró la app, la app se cerraba una y otra vez al abrirla.
    if (!localStorage.getItem(AI_RETRY_KEY)) {
      localStorage.setItem(AI_RETRY_KEY, JSON.stringify({ n: 1, at: Date.now() }));
    }
  }
}

// Variantes (modelo + compresión) que hicieron que el sistema cerrara la app por memoria
// al prepararlas sin GPU. No se vuelven a cargar solas: repetirlo cierra la app otra vez.
export const AI_CRASHED_KEY = 'mqa_ai_crashed';
export function loadCrashed() {
  try { return JSON.parse(localStorage.getItem(AI_CRASHED_KEY)) || []; } catch { return []; }
}
const DTYPE_FILE = { q4: 'model_q4.onnx', q8: 'model_quantized.onnx', q4f16: 'model_q4f16.onnx' };
function markCrashed(modelId, dtype) {
  const list = loadCrashed();
  const key = variantKey(modelId, dtype);
  if (!list.includes(key)) localStorage.setItem(AI_CRASHED_KEY, JSON.stringify([...list, key]));
  // Se borra lo descargado de esa variante: no se va a usar y ocupa cientos de MB
  const file = DTYPE_FILE[dtype];
  if (file && typeof caches !== 'undefined') {
    caches.open('transformers-cache')
      .then(async (cache) => {
        for (const req of await cache.keys()) {
          if (req.url.includes(`/${modelId}/`) && req.url.includes(`/${file}`)) await cache.delete(req);
        }
      })
      .catch(() => { /* sin Cache Storage */ });
  }
}

/** Lo que la app puede usar aquí: lo que dice el navegador menos lo que ya falló. */
export async function effectiveDevice() {
  const device = await probeDevice();
  const gpuFailed = !!localStorage.getItem(GPU_FAILED_KEY);
  return { ...device, ...(gpuFailed ? { webgpu: false, f16: false } : {}), gpuFailed, gpuAvailable: device.webgpu };
}

// Bitácora corta de la carga de la IA, para diagnosticar en el dispositivo real
// (Ajustes → Inteligencia → Detalles). Sin datos personales: sólo modelo, modo y errores.
export const AI_LOG_KEY = 'mqa_ai_log';
export function aiLog(text) {
  try {
    const list = JSON.parse(localStorage.getItem(AI_LOG_KEY) || '[]');
    const t = new Date().toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
    list.push(`${t} ${text}`);
    localStorage.setItem(AI_LOG_KEY, JSON.stringify(list.slice(-25)));
  } catch { /* sin almacenamiento */ }
}

// Reintento automático cuando la IA ya falló en este dispositivo: cada vez espera más
// (30 min, 2 h, 8 h, luego 1 día) para no repetir el mismo fallo en bucle. Una versión
// nueva de la app borra lo aprendido, porque puede traer el arreglo.
const AI_RETRY_KEY = 'mqa_ai_retry';     // { n, at } reintentos automáticos hechos
const AI_FAIL_VERSION_KEY = 'mqa_ai_fail_version';
const RETRY_WAIT_MS = [30, 120, 480, 1440].map((m) => m * 60 * 1000);

export function retryDue(retry, now = Date.now()) {
  if (!retry) return true;
  const wait = RETRY_WAIT_MS[Math.min(Math.max((retry.n || 1) - 1, 0), RETRY_WAIT_MS.length - 1)];
  return now - retry.at >= wait;
}

/** Borra lo aprendido para volver a intentar desde cero (botón "Intentar otra vez"). */
export function clearLoadFailures() {
  localStorage.removeItem(GPU_FAILED_KEY);
  localStorage.removeItem(AI_UNAVAILABLE_KEY);
  localStorage.removeItem(AI_RETRY_KEY);
  const speeds = loadSpeeds();
  for (const k of Object.keys(speeds)) if (speeds[k] === 0) delete speeds[k];
  localStorage.setItem(SPEEDS_KEY, JSON.stringify(speeds));
}

const SPEEDS_KEY = 'mqa_model_speeds'; // tokens/s medidos por modelo (0 = cerró la app)

export function loadSpeeds() {
  try { return JSON.parse(localStorage.getItem(SPEEDS_KEY)) || {}; } catch { return {}; }
}
function saveSpeed(modelId, tps) {
  const speeds = loadSpeeds();
  const prev = speeds[modelId];
  // Promedio suave: una respuesta lenta suelta no condena al modelo
  speeds[modelId] = prev ? prev * 0.7 + tps * 0.3 : tps;
  localStorage.setItem(SPEEDS_KEY, JSON.stringify(speeds));
}

/** Reanuda la descarga cuando la app está visible y hay red. */
let resumeTimer = null;
let resumeAttempts = 0; // reintentos seguidos sin éxito
function scheduleResume(resume, onGiveUp) {
  if (typeof document === 'undefined') return;
  if (++resumeAttempts > 8) { resumeAttempts = 0; onGiveUp(); return; }
  const tryNow = () => {
    if (document.visibilityState !== 'visible' || navigator.onLine === false) return;
    cleanup();
    clearTimeout(resumeTimer);
    resumeTimer = setTimeout(resume, 1500 * resumeAttempts);
  };
  const cleanup = () => {
    document.removeEventListener('visibilitychange', tryNow);
    window.removeEventListener('online', tryNow);
  };
  document.addEventListener('visibilitychange', tryNow);
  window.addEventListener('online', tryNow);
  tryNow(); // si ya está visible y con red, reintenta enseguida
}

export const useStore = create(
  persist(
    (set, get) => ({
      userData: { ...DEFAULT_USER },
      healthData: { ...DEFAULT_HEALTH },
      activeView: 'inicio',
      calendarData: null, // { day, events: [{ start, end, title }], syncedAt } desde el Atajo
      setCalendarData: (calendarData) => set({ calendarData }),

      // Estado volátil (No persistido)
      aiState: {
        isReady: false,
        isThinking: false,
        isGenerating: false,
        progress: 0,
        status: 'Inactiva',
        error: null,
        model: null, // { modelId, modelLabel, device, dtype, level, deviceType }
      },
      worker: null,
      _aiInitializing: false,

      // Acciones de Usuario/Salud
      setUserData: (data) => set((state) => ({
        userData: { ...state.userData, ...data }
      })),

      setView: (view) => set({ activeView: view }),
      // Texto para empezar una conversación desde otra vista (p. ej. el Diario)
      chatDraft: '',
      setChatDraft: (chatDraft) => set({ chatDraft }),
      // Hasta cuándo la IA puede leer el diario (Face ID). No se guarda: al cerrar la app se pierde.
      diaryAccessUntil: 0,
      grantDiaryAccess: () => set({ diaryAccessUntil: Date.now() + DIARY_ACCESS_MS }),
      revokeDiaryAccess: () => set({ diaryAccessUntil: 0 }),

      setHealthData: (data) => set((state) => ({
        healthData: { ...state.healthData, ...data }
      })),

      /**
       * Atajos de Apple abren la app con ?steps=..&hrv=..&heartRate=..&energy=..&sleep=..&cycleDay=..
       * Devuelve los datos aplicados (o null) y limpia la URL.
       */
      syncHealthFromParams: () => {
        const params = new URLSearchParams(window.location.search);
        const intFields = ['steps', 'hrv', 'heartRate', 'energy', 'cycleDay'];
        const update = {};

        for (const key of intFields) {
          const v = parseInt(params.get(key), 10);
          if (Number.isFinite(v)) update[key] = v;
        }
        const sleep = parseFloat(params.get('sleep'));
        if (Number.isFinite(sleep)) update.sleep = sleep;

        if (!Object.keys(update).length) return null;

        get().setHealthData({ ...update, syncedAt: Date.now() });
        // Quitar los parámetros para que una recarga no vuelva a aplicarlos
        const clean = new URL(window.location.href);
        [...intFields, 'sleep'].forEach((k) => clean.searchParams.delete(k));
        window.history.replaceState(null, '', clean.pathname + clean.search + clean.hash);
        console.log('✨ MQA: Biometría sincronizada vía Atajo Apple.');
        return update;
      },

      // Memoria: devuelve los datos realmente nuevos
      addFacts: (texts) => {
        const { facts, added } = mergeFacts(get().userData.facts || [], texts);
        if (added.length) set((state) => ({ userData: { ...state.userData, facts } }));
        return added;
      },
      removeFact: (id) => set((state) => ({
        userData: { ...state.userData, facts: (state.userData.facts || []).filter((f) => f.id !== id) },
      })),

      // Historial de chat (persistido, con tope)
      appendChat: (...messages) => set((state) => ({
        userData: {
          ...state.userData,
          chatHistory: [...(state.userData.chatHistory || []), ...messages].slice(-MAX_CHAT_HISTORY),
        }
      })),

      clearChatHistory: () => set((state) => ({
        userData: { ...state.userData, chatHistory: [] }
      })),

      // Acciones Neurales (Centralizadas)
      setAIState: (data) => set((state) => ({
        aiState: { ...state.aiState, ...data }
      })),

      setWorker: (worker) => set({ worker }),

      initAI: async () => {
        const state = get();
        // Guardia síncrona: evita crear dos workers si initAI se llama dos veces seguidas
        if (state.aiState.isReady || state.worker || state._aiInitializing) return;
        set({ _aiInitializing: true });

        state.setAIState({ status: 'Revisando tu dispositivo…', error: null });

        try {
          const device = await probeDevice();
          const { deviceType } = device;
          const mobile = deviceType === 'iphone' || deviceType === 'ipad' || deviceType === 'phone';

          // Hasta la 4.4.0 un cierre se anotaba como "modelo 0" aunque la culpa fuera de la
          // GPU. En iPhone/iPad esos ceros eran de la GPU: se pasan al aviso nuevo.
          if (!localStorage.getItem(AI_PROBE_V)) {
            const speeds = loadSpeeds();
            if (mobile && Object.values(speeds).some((v) => v === 0)) {
              localStorage.setItem(GPU_FAILED_KEY, '1');
              for (const k of Object.keys(speeds)) if (speeds[k] === 0) delete speeds[k];
              localStorage.setItem(SPEEDS_KEY, JSON.stringify(speeds));
            }
            localStorage.setItem(AI_PROBE_V, '1');
          }

          // La carga anterior no terminó (Safari cerró la app o se trabó): se anota qué falló
          const crashed = localStorage.getItem(AI_LOADING_KEY);
          if (crashed) {
            // Antes de la 4.4.4 no se anotaba la compresión: era q4
            const [crashedId, crashedDevice = 'webgpu', crashedDtype = 'q4'] = crashed.split('|');
            console.warn(`⚠️ MQA: ${crashedId} [${crashedDevice}/${crashedDtype}] no terminó de cargar la última vez.`);
            aiLog(`La carga anterior de ${crashedId} [${crashedDevice}/${crashedDtype}] no terminó (la app se cerró o se trabó)`);
            if (crashedDevice !== 'webgpu') markCrashed(crashedId, crashedDtype);
            recordLoadFailure(crashedId, crashedDevice);
            localStorage.removeItem(AI_LOADING_KEY);
          }

          // Una versión nueva puede traer el arreglo: se olvida lo que falló con la anterior
          const failVersion = localStorage.getItem(AI_FAIL_VERSION_KEY);
          if (failVersion && failVersion !== __APP_VERSION__) {
            aiLog(`Versión nueva (${__APP_VERSION__}): se vuelve a intentar`);
            // Lo de la GPU es de Safari, no de la app: se conserva para no esperar 90 s otra vez
            const gpuFailed = localStorage.getItem(GPU_FAILED_KEY);
            clearLoadFailures();
            if (gpuFailed) localStorage.setItem(GPU_FAILED_KEY, gpuFailed);
            localStorage.removeItem(AI_FAIL_VERSION_KEY);
          }

          // Ya falló también sin GPU: se reintenta sola, cada vez con más espera
          if (localStorage.getItem(AI_UNAVAILABLE_KEY)) {
            let retry = null;
            try { retry = JSON.parse(localStorage.getItem(AI_RETRY_KEY)); } catch { /* vacío */ }
            if (!retryDue(retry)) {
              aiLog('Esperando para reintentar sola');
              get().setAIState({ error: 'UNAVAILABLE', status: 'La IA no pudo cargar; lo intento de nuevo más tarde', isReady: false });
              return;
            }
            const n = (retry?.n || 0) + 1;
            aiLog(`Reintento automático #${n}`);
            localStorage.removeItem(AI_UNAVAILABLE_KEY);
            localStorage.removeItem(GPU_FAILED_KEY);
            localStorage.setItem(AI_RETRY_KEY, JSON.stringify({ n, at: Date.now() }));
          }

          // Si la GPU se trabó antes, se usa el modo sin GPU (más lento pero estable)
          const env = await effectiveDevice();
          const profile = pickProfile({ ...env, level: state.userData.brain, speeds: loadSpeeds(), crashed: loadCrashed() });
          const candidates = profile.candidates;
          // Ninguna variante cabe en la memoria de este dispositivo: no se intenta (cargarla
          // cerraría la app) y el resto de la app sigue igual.
          if (!candidates.length) {
            aiLog('Ningún modelo cabe en la memoria de este dispositivo');
            get().setAIState({ error: 'NO_MEMORY', status: 'La IA no cabe en este dispositivo', isReady: false });
            return;
          }
          const labelOf = (id) => candidates.find((c) => c.modelId === id)?.modelLabel || id;
          let current = candidates[0];

          const workerInstance = new Worker(new URL('../../ai_worker.js', import.meta.url), { type: 'module' });

          workerInstance.onmessage = (e) => {
            const { type, data } = e.data;
            if (type === 'loading') {
              current = { ...current, ...data, modelLabel: labelOf(data.modelId) };
              aiLog(`Cargando ${data.modelId} [${data.device}/${data.dtype}]`);
              get().setAIState({ model: current, progress: 0, status: `Preparando ${current.modelLabel}…` });
            }
            if (type === 'progress') {
              // Avanzó más allá de lo que ya tenía: la descarga sí está progresando
              if ((data.progress || 0) > (get().aiState.progress || 0)) resumeAttempts = 0;
              // Descarga terminada: lo que sigue (crear la sesión en GPU) es lo que puede
              // agotar la memoria. Sólo desde aquí cuenta como "cierre por memoria"; si
              // Safari mata la app en segundo plano a media descarga, no se baja de modelo.
              if (data.progress >= 99 && data.totalMB > 100) {
                localStorage.setItem(AI_LOADING_KEY, `${current.modelId}|${current.device}|${current.dtype}`);
                // Si preparar se traba (pasa con la GPU de algunos iPhone), se corta y se
                // reintenta sin GPU en vez de quedarse en 99% para siempre.
                if (!prepTimer) prepTimer = setTimeout(() => {
                  prepTimer = null;
                  console.warn(`⚠️ MQA: ${current.modelId} [${current.device}] se trabó al preparar.`);
                  aiLog(`Se trabó al preparar ${current.modelId} [${current.device}]: se corta`);
                  localStorage.removeItem(AI_LOADING_KEY);
                  recordLoadFailure(current.modelId, current.device);
                  get().reloadAI();
                }, current.device === 'webgpu' ? PREP_TIMEOUT_MS : PREP_TIMEOUT_WASM_MS);
                if (!get().aiState._prepLogged) {
                  aiLog(`Descarga completa (${data.totalMB} MB); preparando`);
                  get().setAIState({
                    _prepLogged: true,
                    prepStartedAt: Date.now(),
                    prepLimitMs: current.device === 'webgpu' ? PREP_TIMEOUT_MS : PREP_TIMEOUT_WASM_MS,
                  });
                }
              }
              const size = data.totalMB ? ` · ${data.loadedMB}/${data.totalMB} MB` : '';
              const mode = current.device === 'webgpu' ? 'con GPU' : 'sin GPU';
              const status = data.progress >= 99 ? `Preparando ${current.modelLabel} (${mode})` : `Descargando ${current.modelLabel}${size}`;
              get().setAIState({ status, progress: data.progress || 0 });
            }
            if (type === 'log') aiLog(data);
            if (type === 'stats' && current?.modelId) saveSpeed(current.modelId, data.tps);
            if (type === 'ready') {
              clearPrepTimer();
              localStorage.removeItem(AI_RETRY_KEY);
              aiLog(`Lista: ${current.modelId} [${data.device || current.device}]`);
              localStorage.removeItem(AI_LOADING_KEY);
              resumeAttempts = 0;
              const model = data.device ? { ...current, ...data } : get().aiState.model;
              get().setAIState({ isReady: true, status: 'Lista', progress: 100, model });
              console.log(`✨ MQA: ${model.modelLabel} listo vía ${model.device} (${model.dtype}) en ${deviceType}`);
            }
            if (type === 'error' && data?.context === 'init') {
              clearPrepTimer();
              aiLog(`${data.retryable ? 'Pausa' : 'Error'}: ${String(data.message).slice(0, 160)}`);
              localStorage.removeItem(AI_LOADING_KEY);
              workerInstance.terminate();
              set({ worker: null });
              if (data.retryable) {
                // La descarga se cortó (segundo plano o sin red). Lo descargado se guarda
                // por partes: se reanuda sola al volver a la app o al recuperar la red.
                get().setAIState({ status: 'Descarga en pausa · sigue al volver', isReady: false, error: null });
                scheduleResume(() => get().reloadAI(), () => aiLog('Se dejó de reintentar la descarga') ||
                  get().setAIState({ error: data.message, status: 'No pude descargar la IA' }));
              } else {
                // Falló al preparar (no la red): se anota para no repetir lo mismo al abrir
                recordLoadFailure(current.modelId, current.device);
                get().setAIState({ error: data.message, status: 'No pude cargar', isReady: false });
              }
            }
          };
          workerInstance.onerror = (e) => {
            aiLog(`El proceso de la IA falló: ${e.message || 'sin mensaje'}`);
            get().setAIState({ error: e.message || 'Worker falló', status: 'No pude cargar', isReady: false });
          };

          get().setAIState({ model: current, status: `Preparando ${current.modelLabel}…` });
          workerInstance.postMessage({
            type: 'init',
            data: { candidates: candidates.map(({ modelId, device, dtype, wasmDtype }) => ({ modelId, device, dtype, wasmDtype })) }
          });
          set({ worker: workerInstance });
        } catch (err) {
          get().setAIState({ error: err.message, status: 'No pude cargar' });
        } finally {
          set({ _aiInitializing: false });
        }
      },

      // Cambiar de modelo (p. ej. desde Ajustes): termina el worker y vuelve a cargar
      reloadAI: () => {
        clearPrepTimer();
        get().worker?.terminate();
        set({
          worker: null,
          _aiInitializing: false,
          aiState: { isReady: false, isThinking: false, isGenerating: false, progress: 0, status: 'Inactiva', error: null, model: null },
        });
        return get().initAI();
      },

      // "Intentar otra vez" tras un fallo: olvida lo aprendido y prueba de nuevo con GPU
      retryAI: () => {
        clearLoadFailures();
        return get().reloadAI();
      },

      resetState: () => set({
        userData: { ...DEFAULT_USER },
        healthData: { ...DEFAULT_HEALTH },
      })
    }),
    {
      name: 'mini-jefecita-storage',
      storage: createJSONStorage(() => localStorage),
      // Solo persistimos datos de usuario y salud
      partialize: (state) => ({
        userData: state.userData,
        healthData: state.healthData,
        calendarData: state.calendarData,
      }),
      onRehydrateStorage: () => {
        return (rehydratedState, error) => {
          if (error) {
            console.error('❌ Error rehidratando el nucleo:', error);
            return;
          }
          // Migración única desde las keys de la versión Vanilla JS; luego se borran
          try {
            if (rehydratedState && !rehydratedState.userData.onboarded) {
              const legacyUser = localStorage.getItem('user_settings');
              const legacyHealth = localStorage.getItem('health_data');
              if (legacyUser) {
                rehydratedState.setUserData(JSON.parse(legacyUser));
                console.log('✨ MQA: Perfil legacy detectado y migrado.');
              }
              if (legacyHealth) {
                rehydratedState.setHealthData(JSON.parse(legacyHealth));
              }
            }
          } catch (err) {
            console.warn('⚠️ Fallo en puente de migración legacy:', err);
          } finally {
            LEGACY_KEYS.forEach((k) => localStorage.removeItem(k));
          }
        };
      },
    }
  )
);

// Si la app queda abierta (o vuelve al frente) cuando ya toca reintentar, se reintenta sola
if (typeof document !== 'undefined') {
  const maybeRetry = () => {
    if (document.visibilityState !== 'visible') return;
    const { aiState, worker, reloadAI } = useStore.getState();
    if (aiState.error !== 'UNAVAILABLE' || worker) return;
    let retry = null;
    try { retry = JSON.parse(localStorage.getItem(AI_RETRY_KEY)); } catch { /* vacío */ }
    if (retryDue(retry)) reloadAI();
  };
  document.addEventListener('visibilitychange', maybeRetry);
  setInterval(maybeRetry, 5 * 60 * 1000);
}
