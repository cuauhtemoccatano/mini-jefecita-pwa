import React, { useEffect, useMemo, useState } from 'react';
import { Lock, MessageCircle } from 'lucide-react';
import { useStore } from '../js/store/useStore';
import { useAuth } from '../js/hooks/useAuth';
import { saveMemory, isSupabaseConfigured } from '../js/rag_engine.js';
import { dayKey } from '../js/companion.js';

const KEY = 'mqa_journal_entries';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY) || '[]'); } catch { return []; } };

function dayLabel(key) {
  const today = dayKey();
  const y = new Date(); y.setDate(y.getDate() - 1);
  if (key === today) return 'Hoy';
  if (key === dayKey(y)) return 'Ayer';
  const [yy, mm, dd] = key.split('-').map(Number);
  return new Date(yy, mm - 1, dd).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
}

export default function JournalView() {
  const { isLocked, isAuthenticating, authenticate, error } = useAuth();
  const [entries, setEntries] = useState([]);
  const [input, setInput] = useState('');
  const jadeName = useStore((s) => s.userData.jadeName);

  // Ya se verificó con Face ID para abrir el diario: dar permiso a la IA no pide otra vez
  const talkAboutIt = () => {
    const st = useStore.getState();
    st.grantDiaryAccess();
    st.setChatDraft('¿Qué piensas de lo que escribí en mi diario?');
    st.setView('mensajes');
  };

  useEffect(() => { if (!isLocked) setEntries(load()); }, [isLocked]);

  const groups = useMemo(() => {
    const map = new Map();
    for (const e of entries.slice().reverse()) {
      const k = dayKey(new Date(e.date));
      if (!map.has(k)) map.set(k, []);
      map.get(k).push(e);
    }
    return [...map.entries()];
  }, [entries]);

  const save = () => {
    const text = input.trim();
    if (!text) return;
    const entry = { text, date: new Date().toISOString() };
    const next = [...entries, entry];
    setEntries(next);
    localStorage.setItem(KEY, JSON.stringify(next));
    setInput('');
    saveMemory({ type: 'journal', content: entry.text, metadata: { date: entry.date } }).catch(() => {});
    window.navigator?.vibrate?.(10);
  };

  if (isLocked) {
    return (
      <div className="view flex min-h-full flex-col items-center justify-center pb-16 text-center">
        <div className="enter flex h-20 w-20 items-center justify-center rounded-full bg-raised">
          <Lock size={30} strokeWidth={1.8} className="text-accent" aria-hidden="true" />
        </div>
        <h2 className="enter mt-6 font-round text-[22px] font-semibold">Tu diario está cerrado</h2>
        <p className="enter mt-2 max-w-[300px] text-[15px] text-fg-2">
          Solo tú puedes abrirlo, con Face ID, Touch ID o el código de tu dispositivo.
        </p>
        <button onClick={authenticate} disabled={isAuthenticating} className="btn-primary enter mt-8 min-w-[200px]">
          {isAuthenticating ? 'Esperando…' : 'Abrir diario'}
        </button>
        {error && (
          <p className="mt-4 max-w-[300px] text-[14px] text-red-300" role="alert">
            No se pudo abrir. Intenta otra vez.
          </p>
        )}
      </div>
    );
  }

  return (
    <div className="view">
      <div className="enter mt-2 rounded-[22px] bg-raised p-4">
        <label className="sr-only" htmlFor="journal-input">Escribe en tu diario</label>
        <textarea
          id="journal-input"
          className="min-h-[140px] w-full resize-none bg-transparent text-[17px] leading-relaxed outline-none"
          placeholder="¿Qué te dejó el día?"
          value={input}
          onChange={(e) => setInput(e.target.value)}
        />
        <div className="flex items-center justify-between gap-3 pt-2">
          <span className="text-[13px] text-fg-3">{isSupabaseConfigured() ? 'Se guarda cifrado con tu Llave Maestra.' : 'Se guarda en este dispositivo.'}</span>
          <button onClick={save} disabled={!input.trim()} className="btn-primary !min-h-11">Guardar</button>
        </div>
      </div>

      {groups.length > 0 && (
        <button className="btn-quiet enter mt-3 w-full" onClick={talkAboutIt}>
          <MessageCircle size={17} className="mr-2 inline" aria-hidden="true" />Platicarlo con {jadeName}
        </button>
      )}

      {groups.length ? (
        groups.map(([key, list]) => (
          <section key={key}>
            <h2 className="section-title first-letter:uppercase">{dayLabel(key)}</h2>
            <ul className="space-y-6 px-1">
              {list.map((e, i) => (
                <li key={`${e.date}-${i}`}>
                  <p className="whitespace-pre-wrap text-[17px] leading-relaxed">{e.text}</p>
                  <p className="mt-1 text-[13px] text-fg-3">
                    {new Date(e.date).toLocaleTimeString('es-MX', { hour: 'numeric', minute: '2-digit' })}
                  </p>
                </li>
              ))}
            </ul>
          </section>
        ))
      ) : (
        <p className="mt-10 text-center text-[15px] text-fg-2">Tu diario empieza con la primera línea que escribas.</p>
      )}
    </div>
  );
}
