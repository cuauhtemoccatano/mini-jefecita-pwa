import { create } from 'zustand';
import { persist, createJSONStorage } from 'zustand/middleware';
import { pickProfile, probeDevice } from '../device_profile.js';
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

          // Protección contra cierres de Safari por memoria: si la carga anterior de un
          // modelo nunca terminó (la pestaña murió), se marca con velocidad 0 para que la
          // elección automática no lo vuelva a intentar en este dispositivo.
          const crashed = localStorage.getItem(AI_LOADING_KEY);
          if (crashed) {
            console.warn(`⚠️ MQA: ${crashed} no terminó de cargar la última vez; uso uno más ligero.`);
            const speeds = loadSpeeds();
            speeds[crashed] = 0;
            localStorage.setItem(SPEEDS_KEY, JSON.stringify(speeds));
            localStorage.removeItem(AI_LOADING_KEY);
          }
          const profile = pickProfile({ ...device, level: state.userData.brain, speeds: loadSpeeds() });
          let candidates = profile.candidates;
          // Elegido a mano y fue el que cerró la app: se salta esta vez
          if (crashed && candidates.length > 1 && candidates[0].modelId === crashed) candidates = candidates.slice(1);
          const labelOf = (id) => candidates.find((c) => c.modelId === id)?.modelLabel || id;
          let current = candidates[0];

          const workerInstance = new Worker(new URL('../../ai_worker.js', import.meta.url), { type: 'module' });

          workerInstance.onmessage = (e) => {
            const { type, data } = e.data;
            if (type === 'loading') {
              current = { ...current, ...data, modelLabel: labelOf(data.modelId) };
              get().setAIState({ model: current, progress: 0, status: `Preparando ${current.modelLabel}…` });
            }
            if (type === 'progress') {
              // Avanzó más allá de lo que ya tenía: la descarga sí está progresando
              if ((data.progress || 0) > (get().aiState.progress || 0)) resumeAttempts = 0;
              // Descarga terminada: lo que sigue (crear la sesión en GPU) es lo que puede
              // agotar la memoria. Sólo desde aquí cuenta como "cierre por memoria"; si
              // Safari mata la app en segundo plano a media descarga, no se baja de modelo.
              if (data.progress >= 99 && data.totalMB > 100) localStorage.setItem(AI_LOADING_KEY, current.modelId);
              const size = data.totalMB ? ` · ${data.loadedMB}/${data.totalMB} MB` : '';
              const status = data.progress >= 99 ? `Preparando ${current.modelLabel}…` : `Descargando ${current.modelLabel}${size}`;
              get().setAIState({ status, progress: data.progress || 0 });
            }
            if (type === 'stats' && current?.modelId) saveSpeed(current.modelId, data.tps);
            if (type === 'ready') {
              localStorage.removeItem(AI_LOADING_KEY);
              resumeAttempts = 0;
              const model = data.device ? { ...current, ...data } : get().aiState.model;
              get().setAIState({ isReady: true, status: 'Lista', progress: 100, model });
              console.log(`✨ MQA: ${model.modelLabel} listo vía ${model.device} (${model.dtype}) en ${deviceType}`);
            }
            if (type === 'error' && data?.context === 'init') {
              localStorage.removeItem(AI_LOADING_KEY);
              workerInstance.terminate();
              set({ worker: null });
              if (data.retryable) {
                // La descarga se cortó (segundo plano o sin red). Lo descargado se guarda
                // por partes: se reanuda sola al volver a la app o al recuperar la red.
                get().setAIState({ status: 'Descarga en pausa · sigue al volver', isReady: false, error: null });
                scheduleResume(() => get().reloadAI(), () =>
                  get().setAIState({ error: data.message, status: 'No pude descargar la IA' }));
              } else {
                get().setAIState({ error: data.message, status: 'No pude cargar', isReady: false });
              }
            }
          };
          workerInstance.onerror = (e) => {
            get().setAIState({ error: e.message || 'Worker falló', status: 'No pude cargar', isReady: false });
          };

          get().setAIState({ model: current, status: `Preparando ${current.modelLabel}…` });
          workerInstance.postMessage({
            type: 'init',
            data: { candidates: candidates.map(({ modelId, device, dtype }) => ({ modelId, device, dtype })) }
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
        get().worker?.terminate();
        set({
          worker: null,
          _aiInitializing: false,
          aiState: { isReady: false, isThinking: false, isGenerating: false, progress: 0, status: 'Inactiva', error: null, model: null },
        });
        return get().initAI();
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
