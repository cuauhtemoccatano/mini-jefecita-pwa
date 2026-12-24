import React from 'react';
import { Settings, Trash2 } from 'lucide-react';
import { useStore } from '../js/store/useStore';
import { greeting } from '../js/companion.js';
import Orb from './Orb';

const TITLES = {
  ejercicio: 'Salud',
  avisos: 'Avisos',
  diario: 'Diario',
};

/** Estado de la IA en palabras sencillas, para el encabezado de Conversar. */
function useAIStatusLine() {
  return useStore((s) => {
    const a = s.aiState;
    if (a.error === 'NO_MEMORY') return 'Sin IA en este dispositivo';
    if (a.error) return 'No pude despertar. Toca para reintentar.';
    if (a.isGenerating) return 'Escribiendo…';
    if (a.isReady) return 'Aquí estoy';
    if (a.progress >= 99) return 'Preparándose…';
    if (a.progress > 0) return `Despertando · ${Math.round(a.progress)}%`;
    return 'Despertando…';
  });
}

/**
 * Encabezado: saludo en Inicio, título en cada sección y la compañera
 * (esfera + nombre + estado) en Conversar.
 */
export default function Header({ onOpenSettings }) {
  const activeView = useStore((s) => s.activeView);
  const name = useStore((s) => s.userData.name);
  const jadeName = useStore((s) => s.userData.jadeName);
  const hasChat = useStore((s) => s.userData.chatHistory.length > 0);
  const clearChatHistory = useStore((s) => s.clearChatHistory);
  const setView = useStore((s) => s.setView);
  const retryAI = useStore((s) => s.retryAI);
  const aiError = useStore((s) => !!s.aiState.error && s.aiState.error !== 'NO_MEMORY');
  const status = useAIStatusLine();

  const settingsBtn = (
    <button className="icon-btn" aria-label="Ajustes" onClick={onOpenSettings}>
      <Settings size={22} strokeWidth={1.8} />
    </button>
  );

  if (activeView === 'mensajes') {
    const clear = () => {
      if (window.confirm(`¿Borrar la conversación? ${jadeName} olvidará lo que hablaron aquí.`)) clearChatHistory();
    };
    return (
      <header className="app-header border-b border-line">
        <div className="mx-auto flex max-w-[680px] items-center gap-3 px-4 py-2.5 md:px-8">
          <Orb size={36} />
          <button
            className="min-w-0 flex-1 text-left"
            onClick={aiError ? () => retryAI() : undefined}
            disabled={!aiError}
          >
            <span className="block truncate font-round text-[17px] font-semibold leading-tight">{jadeName}</span>
            <span className={`block truncate text-[13px] ${aiError ? 'text-red-300' : 'text-fg-2'}`} aria-live="polite">{status}</span>
          </button>
          {hasChat && (
            <button className="icon-btn" aria-label="Borrar conversación" onClick={clear}>
              <Trash2 size={20} strokeWidth={1.8} />
            </button>
          )}
          {settingsBtn}
        </div>
      </header>
    );
  }

  const isHome = activeView === 'inicio';
  return (
    <header className="app-header">
      <div className="mx-auto flex max-w-[680px] items-end gap-3 px-5 pb-2 pt-4 md:px-10 md:pt-8">
        <div className="min-w-0 flex-1">
          {isHome && <p className="text-[15px] text-fg-2">{greeting()},</p>}
          <h1 className="truncate font-round text-[30px] font-bold leading-tight tracking-[-0.01em]">
            {isHome ? name : TITLES[activeView] || ''}
          </h1>
        </div>
        {!isHome && (
          <button className="icon-btn" aria-label={`Hablar con ${jadeName}`} onClick={() => setView('mensajes')}>
            <Orb size={26} />
          </button>
        )}
        {settingsBtn}
      </div>
    </header>
  );
}
