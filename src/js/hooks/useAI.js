import { useCallback } from 'react';
import { useStore } from '../store/useStore';
import { buildRAGContext, saveMemory } from '../rag_engine.js';

const HISTORY_IN_PROMPT = 10; // últimos mensajes que ve el modelo (contexto corto = más rápido en iPhone)

/**
 * Hook de IA: Neural Link
 * El worker vive en el store global (`useStore`) para no duplicarlo en iOS/Safari.
 *
 * generate(text, onChunk, onComplete, options)
 *   options.saveToHistory  guarda pregunta y respuesta en el chat (ChatView)
 *   options.useHistory     incluye la conversación previa en el contexto
 *   options.useMemory      añade memoria semántica (RAG) si Supabase está configurado
 */
export function useAI() {
  const worker = useStore((s) => s.worker);
  const aiState = useStore((s) => s.aiState);
  const initAI = useStore((s) => s.initAI);

  const generate = useCallback(async (userMessage, onChunk, onComplete, options = {}) => {
    const { saveToHistory = false, useHistory = true, useMemory = true, settings } = options;
    const store = useStore.getState();
    const { userData } = store;

    if (!worker || !store.aiState.isReady || store.aiState.isGenerating) return false;

    store.setAIState({ isThinking: true, isGenerating: true });
    if (saveToHistory) store.appendChat({ role: 'user', content: userMessage });

    let ragContext = '';
    if (useMemory) {
      try { ragContext = await buildRAGContext(userMessage); }
      catch { console.warn('⚠️ MQA: RAG Context unavailable.'); }
    }

    const now = new Date().toLocaleString('es-MX');
    const system = [
      `Eres ${userData.jadeName}, la asistente personal de ${userData.name}. Responde siempre en español, de forma cálida, clara y breve.`,
      `Fecha y hora: ${now}.`,
      ragContext,
    ].filter(Boolean).join('\n');

    // Historial previo (sin el mensaje recién agregado)
    const history = useHistory
      ? (useStore.getState().userData.chatHistory || [])
          .slice(saveToHistory ? 0 : undefined, saveToHistory ? -1 : undefined)
          .slice(-HISTORY_IN_PROMPT)
          .filter((m) => m.role === 'user' || m.role === 'assistant')
      : [];

    const messages = [
      { role: 'system', content: system },
      ...history.map(({ role, content }) => ({ role, content })),
      { role: 'user', content: userMessage },
    ];

    return new Promise((resolve) => {
      const finish = (ok) => {
        worker.removeEventListener('message', handler);
        useStore.getState().setAIState({ isThinking: false, isGenerating: false });
        resolve(ok);
      };

      const handler = (e) => {
        const { type, data } = e.data;
        if (type === 'chunk') {
          useStore.getState().setAIState({ isThinking: false });
          onChunk?.(data);
        }
        if (type === 'complete') {
          if (saveToHistory && data) {
            useStore.getState().appendChat({ role: 'assistant', content: data });
            saveMemory({ type: 'chat', content: `Usuario: ${userMessage}\n${userData.jadeName}: ${data}` });
          }
          onComplete?.(data);
          finish(true);
        }
        if (type === 'error' && data?.context === 'generate') {
          onComplete?.(null, data.message);
          finish(false);
        }
      };

      worker.addEventListener('message', handler);
      worker.postMessage({ type: 'generate', data: { messages, settings } });
    });
  }, [worker]);

  return {
    isReady: aiState.isReady,
    isGenerating: aiState.isGenerating,
    status: aiState.status,
    progress: aiState.progress,
    error: aiState.error,
    model: aiState.model,
    initAI,
    generate
  };
}
