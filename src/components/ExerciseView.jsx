import React, { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { loadActivity, saveActivity, computeStreak, lastSevenDays } from '../js/activity.js';

const PRESETS = [10, 20, 30, 45];

export default function ExerciseView() {
  const [history, setHistory] = useState(loadActivity);
  const [minutes, setMinutes] = useState('');
  const [saved, setSaved] = useState(null);

  const streak = useMemo(() => computeStreak(history), [history]);
  const week = useMemo(() => lastSevenDays(history), [history]);
  const weekTotal = week.reduce((n, d) => n + d.minutes, 0);
  const activeDays = week.filter((d) => d.minutes > 0).length;

  const log = (value) => {
    const duration = parseInt(value, 10);
    if (!Number.isFinite(duration) || duration <= 0 || duration > 600) return;
    const next = [...history, { duration, date: new Date().toISOString() }];
    setHistory(next);
    saveActivity(next);
    setMinutes('');
    setSaved(duration);
    setTimeout(() => setSaved(null), 2500);
    window.navigator?.vibrate?.(10);
  };

  const recent = history.slice().reverse().slice(0, 20);

  return (
    <div className="view">
      {/* Semana */}
      <section className="enter mt-2" aria-label="Tu semana">
        <div className="flex items-baseline justify-between gap-4">
          <p className="font-round text-[44px] font-bold leading-none tracking-[-0.02em]">
            {streak}
            <span className="ml-2 text-[17px] font-medium tracking-normal text-fg-2">
              {streak === 1 ? 'día seguido' : 'días seguidos'}
            </span>
          </p>
        </div>
        <p className="mt-2 text-[15px] text-fg-2">
          {weekTotal
            ? `Esta semana: ${weekTotal} min en ${activeDays} ${activeDays === 1 ? 'día' : 'días'}.`
            : 'Esta semana todavía no hay registros.'}
        </p>
        <ol className="mt-5 grid grid-cols-7 gap-2" aria-label="Últimos 7 días">
          {week.map((d) => (
            <li key={d.key} className="flex flex-col items-center gap-2">
              <span
                className="flex h-10 w-10 items-center justify-center rounded-full text-[13px] font-semibold"
                style={d.minutes
                  ? { background: 'var(--primary)', color: 'var(--primary-contrast)' }
                  : { background: 'var(--ink-raised)', color: 'var(--fg-3)', outline: d.isToday ? '1.5px solid var(--fg-3)' : 'none', outlineOffset: '-1.5px' }}
                aria-label={`${d.key}: ${d.minutes ? `${d.minutes} minutos` : 'sin actividad'}`}
              >
                {d.minutes ? <Check size={16} strokeWidth={2.6} aria-hidden="true" /> : null}
              </span>
              <span className={`text-[12px] ${d.isToday ? 'font-semibold text-fg' : 'text-fg-3'}`}>{d.initial}</span>
            </li>
          ))}
        </ol>
      </section>

      {/* Registrar */}
      <h2 className="section-title">Registrar actividad</h2>
      <div className="grid grid-cols-4 gap-2">
        {PRESETS.map((m) => (
          <button key={m} className="btn-quiet !px-2" onClick={() => log(m)}>{m} min</button>
        ))}
      </div>
      <form
        className="mt-3 flex gap-2"
        onSubmit={(e) => { e.preventDefault(); log(minutes); }}
      >
        <label className="sr-only" htmlFor="minutes">Minutos</label>
        <input
          id="minutes"
          type="number"
          inputMode="numeric"
          min="1"
          max="600"
          className="field flex-1"
          placeholder="Otro tiempo, en minutos"
          value={minutes}
          onChange={(e) => setMinutes(e.target.value)}
        />
        <button type="submit" className="btn-primary" disabled={!minutes}>Guardar</button>
      </form>
      <p className="mt-2 h-5 px-1 text-[14px] text-accent" aria-live="polite">
        {saved ? `Guardé ${saved} min. ¡Bien!` : ''}
      </p>

      {/* Historial */}
      <h2 className="section-title">Historial</h2>
      {recent.length ? (
        <ul className="group">
          {recent.map((item, i) => (
            <li key={`${item.date}-${i}`} className="row justify-between">
              <span className="text-[16px]">{item.duration} min</span>
              <span className="text-[14px] text-fg-2">
                {new Date(item.date).toLocaleDateString('es-MX', { weekday: 'short', day: 'numeric', month: 'short' })}
              </span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="px-1 text-[15px] text-fg-2">Aún no registras actividad. Toca uno de los tiempos de arriba para empezar.</p>
      )}
    </div>
  );
}
