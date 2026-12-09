import React, { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { useStore } from '../js/store/useStore';

const INHALE = 4000;
const EXHALE = 6000; // exhalar más largo que inhalar calma el cuerpo
const LENGTHS = [1, 3, 5];

/**
 * Calma: respiración guiada. La esfera de la compañera crece al inhalar
 * y se encoge al exhalar (4 s / 6 s, seis respiraciones por minuto).
 */
export default function ZenView() {
  const setView = useStore((s) => s.setView);
  const [stage, setStage] = useState('intro'); // intro | breathing | done
  const [minutes, setMinutes] = useState(1);
  const [phase, setPhase] = useState('exhale');
  const [remaining, setRemaining] = useState(0);
  const timers = useRef([]);

  const clearTimers = () => { timers.current.forEach(clearTimeout); timers.current = []; };
  useEffect(() => clearTimers, []);
  useEffect(() => {
    const onKey = (e) => { if (e.key === 'Escape') setView('inicio'); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setView]);

  useEffect(() => {
    if (stage !== 'breathing') return;
    const end = Date.now() + minutes * 60000;
    const tick = setInterval(() => {
      const left = Math.max(0, end - Date.now());
      setRemaining(left);
      if (left === 0) { clearInterval(tick); clearTimers(); setStage('done'); }
    }, 250);

    const cycle = () => {
      setPhase('inhale');
      timers.current.push(setTimeout(() => {
        setPhase('exhale');
        timers.current.push(setTimeout(cycle, EXHALE));
      }, INHALE));
    };
    // Un respiro para que la esfera arranque pequeña
    timers.current.push(setTimeout(cycle, 600));
    return () => { clearInterval(tick); clearTimers(); };
  }, [stage, minutes]);

  const start = () => { setPhase('exhale'); setRemaining(minutes * 60000); setStage('breathing'); };
  const close = () => setView('inicio');

  const secs = Math.ceil(remaining / 1000);
  const clock = `${Math.floor(secs / 60)}:${String(secs % 60).padStart(2, '0')}`;
  const big = stage === 'breathing' && phase === 'inhale';

  return (
    <div className="fixed inset-0 z-50 flex flex-col bg-ink" role="dialog" aria-modal="true" aria-label="Respiración guiada">
      <div className="ambient" aria-hidden="true" />
      <div className="relative z-10 flex justify-end px-3" style={{ paddingTop: 'calc(var(--safe-top) + 8px)' }}>
        <button className="icon-btn" aria-label="Cerrar" onClick={close}><X size={24} /></button>
      </div>

      <div className="relative z-10 flex flex-1 flex-col items-center justify-center px-6 text-center">
        <span
          className="orb"
          data-state="still"
          aria-hidden="true"
          style={{
            '--orb-size': 'min(56vw, 240px)',
            transform: `scale(${big ? 1 : 0.55})`,
            transition: `transform ${big ? INHALE : EXHALE}ms cubic-bezier(0.37, 0, 0.63, 1)`,
          }}
        />

        <div className="mt-12 min-h-[120px]">
          {stage === 'intro' && (
            <>
              <h2 className="font-round text-[26px] font-semibold">Respira conmigo</h2>
              <p className="mx-auto mt-2 max-w-[300px] text-[15px] text-fg-2">
                Inhala cuando la esfera crezca y suelta el aire despacio cuando se haga pequeña.
              </p>
            </>
          )}
          {stage === 'breathing' && (
            <>
              <p className="font-round text-[30px] font-semibold" aria-live="assertive">
                {phase === 'inhale' ? 'Inhala' : 'Exhala'}
              </p>
              <p className="mt-2 text-[15px] text-fg-2">{clock}</p>
            </>
          )}
          {stage === 'done' && (
            <>
              <h2 className="font-round text-[26px] font-semibold">Bien hecho</h2>
              <p className="mx-auto mt-2 max-w-[300px] text-[15px] text-fg-2">Quédate un momento así antes de volver.</p>
            </>
          )}
        </div>
      </div>

      <div className="relative z-10 flex flex-col items-center gap-4 px-6" style={{ paddingBottom: 'calc(var(--safe-bottom) + 28px)' }}>
        {stage === 'intro' && (
          <>
            <div className="flex gap-2" role="radiogroup" aria-label="Duración">
              {LENGTHS.map((m) => (
                <button
                  key={m}
                  role="radio"
                  aria-checked={minutes === m}
                  onClick={() => setMinutes(m)}
                  className={`btn-quiet min-w-[76px] ${minutes === m ? '!bg-fg !text-ink' : ''}`}
                >
                  {m} min
                </button>
              ))}
            </div>
            <button className="btn-primary w-full max-w-[320px]" onClick={start}>Empezar</button>
          </>
        )}
        {stage === 'breathing' && (
          <button className="btn-quiet min-w-[160px]" onClick={() => { clearTimers(); setStage('done'); }}>Terminar</button>
        )}
        {stage === 'done' && (
          <div className="flex w-full max-w-[320px] flex-col gap-2">
            <button className="btn-primary" onClick={close}>Volver al inicio</button>
            <button className="btn-quiet" onClick={() => setStage('intro')}>Otra vez</button>
          </div>
        )}
      </div>
    </div>
  );
}
