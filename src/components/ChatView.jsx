import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUp, BookOpen, X } from 'lucide-react';
import { unlockDiaryForAI } from '../js/hooks/useAuth';
import { loadDiary, diaryOpen } from '../js/diary.js';
import { useStore } from '../js/store/useStore';
import { useAI } from '../js/hooks/useAI';
import Orb from './Orb';

const STARTERS = ['¿Cómo me organizo hoy?', 'Necesito desahogarme', 'Dame una idea para moverme'];

export default function ChatView() {
  const name = useStore((s) => s.userData.name);
  const jadeName = useStore((s) => s.userData.jadeName);
  const history = useStore((s) => s.userData.chatHistory);
  const retryAI = useStore((s) => s.retryAI);
  const aiStatus = useStore((s) => s.aiState.status);
  const { isReady, isGenerating, progress, error, initAI, generate } = useAI();
  const prepStartedAt = useStore((s) => s.aiState.prepStartedAt);
  const prepLimitMs = useStore((s) => s.aiState.prepLimitMs);
  const [tick, setTick] = useState(0);
  const preparing = !isReady && !error && progress >= 99 && !!prepStartedAt;
  useEffect(() => {
    if (!preparing) return undefined;
    const t = setInterval(() => setTick((n) => n + 1), 1000);
    return () => clearInterval(t);
  }, [preparing]);
  const prepSecs = preparing ? Math.max(0, Math.floor((Date.now() - prepStartedAt) / 1000)) : 0;
  const fmtSecs = (n) => `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
  void tick;
  const [input, setInput] = useState('');
  const [streaming, setStreaming] = useState(null); // null = sin respuesta en curso
  const [sendError, setSendError] = useState(null);
  const diaryUntil = useStore((s) => s.diaryAccessUntil);
  const revokeDiary = useStore((s) => s.revokeDiaryAccess);
  const chatDraft = useStore((s) => s.chatDraft);
  const [now, setNow] = useState(() => Date.now());
  const [hasDiary] = useState(() => loadDiary().length > 0);
  const reading = diaryOpen(diaryUntil, now);

  // Revisa cada 30 s si el permiso para leer el diario ya venció
  useEffect(() => {
    if (!diaryUntil) return undefined;
    const t = setInterval(() => setNow(Date.now()), 30000);
    return () => clearInterval(t);
  }, [diaryUntil]);

  // Texto que llega desde otra vista (p. ej. "Platicarlo" en el Diario)
  useEffect(() => {
    if (!chatDraft) return;
    setInput(chatDraft);
    useStore.getState().setChatDraft('');
    inputRef.current?.focus();
  }, [chatDraft]);

  const allowDiary = async () => {
    try { await unlockDiaryForAI(); setNow(Date.now()); }
    catch { setSendError('No se pudo verificar que eres tú.'); }
  };
  const endRef = useRef(null);
  const inputRef = useRef(null);

  useEffect(() => { if (!isReady) initAI(); }, [isReady, initAI]);
  useEffect(() => { endRef.current?.scrollIntoView({ block: 'end' }); }, [history.length, streaming]);

  // El campo crece con el texto hasta 5 líneas
  useLayoutEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 132)}px`;
  }, [input]);

  const send = async (raw) => {
    const text = (raw ?? input).trim();
    if (!text || isGenerating || !isReady) return;
    setInput('');
    setSendError(null);
    setStreaming('');
    await generate(text,
      (chunk) => setStreaming(chunk),
      (_final, err) => {
        setStreaming(null);
        if (err) setSendError('No pude responder esta vez. Intenta de nuevo.');
      },
      { saveToHistory: true }
    );
  };

  const onKeyDown = (e) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  };

  const canSend = isReady && !isGenerating && input.trim().length > 0;

  return (
    <>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <div className="mx-auto flex max-w-[680px] flex-col gap-3 px-4 py-5 md:px-8">
          {history.length === 0 && streaming === null && (
            <div className="enter flex flex-col items-center py-10 text-center">
              <Orb size={72} />
              <p className="mt-6 max-w-[320px] font-round text-[20px] font-medium leading-snug">
                Hola, {name}. Soy {jadeName}. ¿De qué quieres hablar?
              </p>
              {isReady && (
                <div className="mt-6 flex flex-wrap justify-center gap-2">
                  {STARTERS.map((s) => (
                    <button key={s} className="btn-quiet" onClick={() => send(s)}>{s}</button>
                  ))}
                </div>
              )}
            </div>
          )}

          {history.map((m, i) => (
            <div
              key={i}
              className={`max-w-[85%] whitespace-pre-wrap rounded-[20px] px-4 py-2.5 text-[16px] leading-snug ${
                m.role === 'user'
                  ? 'self-end rounded-br-md bg-primary text-on-primary'
                  : 'self-start rounded-bl-md bg-raised text-fg'
              }`}
            >
              {m.content}
            </div>
          ))}

          {streaming !== null && (
            <div className="max-w-[85%] self-start whitespace-pre-wrap rounded-[20px] rounded-bl-md bg-raised px-4 py-2.5 text-[16px] leading-snug" aria-live="polite">
              {streaming || <span className="typing" aria-label={`${jadeName} está escribiendo`}><span /><span /><span /></span>}
            </div>
          )}

          {!isReady && !error && (
            <div className="mx-auto mt-4 w-full max-w-[300px] text-center">
              <p className="text-[14px] text-fg-2">
                {preparing
                  ? <>{aiStatus} · {fmtSecs(prepSecs)}</>
                  : progress >= 99 ? aiStatus : <>Despertando a {jadeName}{progress > 0 ? ` · ${Math.round(progress)}%` : '…'}</>}
              </p>
              <div className="mt-2 h-1 overflow-hidden rounded-full bg-raised">
                {preparing
                  ? <div className="prep-bar h-full w-1/3 rounded-full bg-primary" />
                  : <div className="h-full rounded-full bg-primary transition-[width] duration-300" style={{ width: `${progress || 4}%` }} />}
              </div>
              <p className="mt-2 text-[13px] text-fg-3">
                {preparing
                  ? `Ya está descargada. Ahora la preparo en tu dispositivo; si pasan ${fmtSecs(Math.round(prepLimitMs / 1000))} sin terminar, pruebo de otra forma. No cierres la app.`
                  : progress >= 99
                  ? 'Ya está descargada. Prepararla puede tardar hasta un minuto; no cierres la app.'
                  : 'La primera vez tarda unos minutos. Después queda guardada en tu dispositivo.'}
              </p>
            </div>
          )}

          {error && (
            <div className="mx-auto mt-4 max-w-[320px] text-center" role="alert">
              <p className="text-[15px]">No pude despertar a {jadeName}.</p>
              <p className="mt-1 text-[13px] text-fg-2">
                {error === 'NO_MEMORY'
                  ? 'Este dispositivo no tiene memoria suficiente para mí: al prepararme, el sistema cerraba la app. El resto de la app funciona igual.'
                  : error === 'UNAVAILABLE'
                  ? 'Esta vez no cargó. Lo vuelvo a intentar sola en un rato; el resto de la app funciona igual.'
                  : 'Puede que el dispositivo se haya quedado sin memoria. Cierra otras apps y vuelve a intentar.'}
              </p>
              {error !== 'NO_MEMORY' && (
                <button className="btn-quiet mt-3" onClick={() => retryAI()}>Intentar otra vez</button>
              )}
            </div>
          )}

          {sendError && <p className="self-start px-1 text-[14px] text-red-300" role="alert">{sendError}</p>}
          <div ref={endRef} />
        </div>
      </div>

      <form
        className="shrink-0 border-t border-line"
        onSubmit={(e) => { e.preventDefault(); send(); }}
      >
        {(reading || hasDiary) && (
          <div className="mx-auto flex max-w-[680px] px-3 pt-2 md:px-8">
            {reading ? (
              <span className="inline-flex items-center gap-1.5 rounded-full bg-raised py-1 pl-3 pr-1 text-[13px] text-fg-2">
                <BookOpen size={14} className="text-accent" aria-hidden="true" />
                {jadeName} puede leer tu diario
                <button type="button" className="flex h-7 w-7 items-center justify-center rounded-full" aria-label="Ya no leer mi diario" onClick={revokeDiary}>
                  <X size={14} />
                </button>
              </span>
            ) : (
              <button type="button" className="inline-flex min-h-8 items-center gap-1.5 rounded-full bg-raised px-3 text-[13px] text-fg-2" onClick={allowDiary}>
                <BookOpen size={14} aria-hidden="true" />Dejar que lea mi diario
              </button>
            )}
          </div>
        )}
        <div className="mx-auto flex max-w-[680px] items-end gap-2 px-3 py-2.5 md:px-8">
          <label className="sr-only" htmlFor="chat-input">Mensaje para {jadeName}</label>
          <textarea
            id="chat-input"
            ref={inputRef}
            rows={1}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={onKeyDown}
            enterKeyHint="send"
            placeholder={isReady ? `Escríbele a ${jadeName}` : 'Un momento…'}
            disabled={!isReady}
            className="field max-h-[132px] min-h-11 flex-1 resize-none !rounded-[22px] !py-2.5 leading-snug"
          />
          <button
            type="submit"
            disabled={!canSend}
            aria-label="Enviar"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-primary text-on-primary transition-opacity disabled:opacity-30"
          >
            <ArrowUp size={22} strokeWidth={2.4} />
          </button>
        </div>
      </form>
    </>
  );
}
