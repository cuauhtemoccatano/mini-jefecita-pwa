import React, { useEffect, useMemo, useState } from 'react';
import { Bell, Footprints, PenLine, Wind, ChevronRight, Leaf, CalendarDays } from 'lucide-react';
import { useStore } from '../js/store/useStore';
import { useAI } from '../js/hooks/useAI';
import { useHealth } from '../js/hooks/useHealth';
import { getUpdateState, subscribeUpdate, checkForUpdate } from '../js/update_guard.js';
import { authoredLine, cleanCompanionLine, canSpeakOnHome, dayKey, partOfDay } from '../js/companion.js';
import { loadActivity, computeStreak, minutesToday } from '../js/activity.js';
import Orb from './Orb';
import { nextEvent } from '../js/phone_sync.js';

let noteInFlight = false; // una sola generación a la vez, aunque Inicio se vuelva a montar

function readJSON(key) {
  try { return JSON.parse(localStorage.getItem(key) || '[]'); } catch { return []; }
}

/** La frase de la compañera para este momento del día: del modelo si es buena, si no, escrita a mano. */
function useCompanionNote() {
  const name = useStore((s) => s.userData.name);
  const note = useStore((s) => s.userData.dailyNote);
  const setUserData = useStore((s) => s.setUserData);
  const { healthData, hasData } = useHealth();
  const { isReady, model, generate } = useAI();

  const day = dayKey();
  const part = partOfDay();
  const cached = note && note.day === day && note.part === part ? note : null;

  useEffect(() => {
    if (cached || noteInFlight || !isReady || !canSpeakOnHome(model)) return;
    noteInFlight = true;
    const examples = {
      mañana: ['Buenos días. Hoy ve paso a paso, sin prisa.', 'Empieza el día con calma; aquí estoy contigo.'],
      tarde: ['¿Cómo va tu tarde? Tómate un respiro si lo necesitas.', 'Vas bien. Lo que falta puede esperar un momento.'],
      noche: ['Ya hiciste suficiente por hoy. Descansa.', 'Que tengas una noche tranquila. Mañana seguimos.'],
    }[part];
    const prompt = `Escribe un saludo breve y cálido para ${name}. Es de ${part}. Usa español sencillo y tutea. Máximo 15 palabras. Sin números, sin emojis, sin comillas.\nEjemplos:\n- ${examples[0]}\n- ${examples[1]}\nTu saludo:`;
    generate(prompt, () => {}, (final) => {
      noteInFlight = false;
      const text = cleanCompanionLine(final);
      if (!text) console.info('MQA: frase del modelo descartada:', final);
      setUserData({ dailyNote: { day, part, text } });
    }, { saveToHistory: false, useHistory: false, useMemory: false, settings: { do_sample: false, max_new_tokens: 48 } });
  }, [isReady, cached]);

  return cached?.text || authoredLine();
}

function Row({ icon: Icon, title, detail, onClick, trailing }) {
  return (
    <button className="row" onClick={onClick}>
      <Icon size={22} strokeWidth={1.8} className="shrink-0 text-fg-2" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-[16px] leading-snug">{title}</span>
        {detail && <span className="block truncate text-[14px] text-fg-2">{detail}</span>}
      </span>
      {trailing && <span className="shrink-0 text-[14px] text-fg-2">{trailing}</span>}
      <ChevronRight size={18} className="shrink-0 text-fg-3" aria-hidden="true" />
    </button>
  );
}

export default function HomeView() {
  const jadeName = useStore((s) => s.userData.jadeName);
  const setView = useStore((s) => s.setView);
  const { trend, hasData, healthData } = useHealth();
  const { isReady, model, status, error } = useAI();
  const line = useCompanionNote();
  const [update, setUpdate] = useState(getUpdateState);
  useEffect(() => subscribeUpdate(setUpdate), []);

  const calendarData = useStore((s) => s.calendarData);
  const agenda = useMemo(() => {
    if (!calendarData?.events?.length || (calendarData.day && calendarData.day !== dayKey())) return null;
    const now = new Date().toTimeString().slice(0, 5);
    return { next: nextEvent(calendarData, now), count: calendarData.events.length };
  }, [calendarData]);

  const today = useMemo(() => {
    const reminders = readJSON('mqa_reminders').filter((t) => !t.completed);
    const activity = loadActivity();
    const journal = readJSON('mqa_journal_entries');
    const wroteToday = journal.some((e) => dayKey(new Date(e.date)) === dayKey());
    return {
      reminders,
      minutes: minutesToday(activity),
      streak: computeStreak(activity),
      wroteToday,
    };
  }, []);

  const firstReminder = today.reminders[0];

  return (
    <div className="view">
      {/* La compañera */}
      <section className="enter mt-2 flex items-start gap-4" aria-label={`Mensaje de ${jadeName}`}>
        <button onClick={() => setView('mensajes')} aria-label={`Hablar con ${jadeName}`} className="mt-1 rounded-full">
          <Orb size={52} />
        </button>
        <figure className="min-w-0 flex-1">
          <blockquote className="font-round text-[22px] font-medium leading-[1.3] tracking-[-0.005em] text-fg" aria-live="polite">
            {line}
          </blockquote>
          <figcaption className="mt-2 text-[14px] text-fg-2">{jadeName}</figcaption>
        </figure>
      </section>

      {trend && (
        <button
          onClick={() => setView(trend.view)}
          className="enter mt-6 flex w-full items-center gap-4 rounded-[22px] p-4 text-left"
          style={{ background: 'color-mix(in oklch, var(--primary) 14%, var(--ink-raised))' }}
        >
          <Leaf size={22} className="shrink-0 text-accent" aria-hidden="true" />
          <span className="min-w-0 flex-1">
            <span className="block text-[16px] font-semibold">{trend.title}</span>
            <span className="block text-[14px] text-fg-2">{trend.desc}</span>
          </span>
          <span className="shrink-0 text-[15px] font-semibold text-accent">{trend.actionLabel}</span>
        </button>
      )}

      <h2 className="section-title">Para hoy</h2>
      <div className="group enter">
        {agenda && (
          <Row
            icon={CalendarDays}
            title={agenda.next ? `${agenda.next.start ? `${agenda.next.start} · ` : ''}${agenda.next.title}` : 'Ya no tienes eventos hoy'}
            detail={`${agenda.count} evento${agenda.count === 1 ? '' : 's'} en tu calendario hoy`}
            onClick={() => setView('conversar')}
          />
        )}
        <Row
          icon={Bell}
          title={firstReminder ? firstReminder.text : 'Nada pendiente'}
          detail={
            today.reminders.length > 1
              ? `y ${today.reminders.length - 1} aviso${today.reminders.length > 2 ? 's' : ''} más`
              : firstReminder ? 'Tu próximo aviso' : 'Agrega algo que no quieras olvidar'
          }
          onClick={() => setView('avisos')}
        />
        <Row
          icon={Footprints}
          title={today.minutes ? `Te moviste ${today.minutes} min` : '¿Te moviste hoy?'}
          detail={today.streak >= 2
            ? `${today.streak} días seguidos`
            : today.minutes ? 'Bien hecho' : 'Registra aunque sean 10 minutos'}
          onClick={() => setView('ejercicio')}
        />
        <Row
          icon={PenLine}
          title={today.wroteToday ? 'Ya escribiste hoy' : 'Escribe una línea en tu diario'}
          detail={today.wroteToday ? 'Puedes agregar algo más' : '¿Qué te dejó el día?'}
          onClick={() => setView('diario')}
        />
        <Row
          icon={Wind}
          title="Un minuto para respirar"
          detail="Respiración guiada"
          onClick={() => setView('zen')}
        />
      </div>

      {hasData && (
        <>
          <h2 className="section-title">Tu cuerpo</h2>
          <dl className="group grid grid-cols-3 !divide-x divide-line [&>*]:!border-t-0">
            {[
              ['Pasos', healthData.steps ? healthData.steps.toLocaleString('es-MX') : '—'],
              ['Variabilidad', Number.isFinite(healthData.hrv) ? `${healthData.hrv} ms` : '—'],
              ['Sueño', Number.isFinite(healthData.sleep) ? `${healthData.sleep} h` : '—'],
            ].map(([label, value]) => (
              <div key={label} className="px-4 py-3">
                <dt className="text-[13px] text-fg-2">{label}</dt>
                <dd className="font-round text-[20px] font-semibold">{value}</dd>
              </div>
            ))}
          </dl>
          <p className="mt-2 px-1 text-[13px] text-fg-3">
            Desde Salud de Apple · {new Date(healthData.syncedAt).toLocaleString('es-MX', { weekday: 'short', hour: '2-digit', minute: '2-digit' })}
          </p>
        </>
      )}

      {/* Versión y estado de la IA: referencia para saber si la app está al día */}
      <footer className="mt-12 space-y-1 text-center text-[13px] text-fg-3">
        <p>
          Versión {__APP_VERSION__} · build {__BUILD_ID__}
          {update.latest && !update.stale && <span> · al día</span>}
        </p>
        {update.stale && (
          <button
            onClick={() => { sessionStorage.removeItem('mqa_reloaded_for_build'); checkForUpdate({ force: true }); }}
            className="btn-quiet mt-1 text-accent"
          >
            Actualizar a la versión {update.latest}
          </button>
        )}
        <p>
          IA: {error
            ? 'no pudo cargar'
            : isReady && model
              ? `${model.modelLabel} · ${model.device === 'webgpu' ? 'GPU' : 'CPU'} · ${model.dtype}`
              : status || 'apagada'}
        </p>
      </footer>
    </div>
  );
}
