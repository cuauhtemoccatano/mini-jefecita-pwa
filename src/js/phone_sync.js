/**
 * Salud y calendario desde el iPhone, sin app nativa.
 *
 * Una PWA no puede leer HealthKit ni el calendario. Un Atajo de iPhone sí: lee los
 * datos y hace POST a la tabla `phone_sync` de Supabase (ver
 * supabase/migrations/20261209_phone_sync.sql) con el x-device-id de este dispositivo.
 * La app recoge esos envíos al abrirse o al volver a primer plano y los borra.
 *
 * Antes se intentaba pasar los datos en la URL, pero desde iOS 17 la app instalada
 * en la pantalla de inicio guarda sus datos aparte de Safari: el Atajo abría Safari
 * y los datos nunca llegaban a la app.
 */
import { supabase } from './supabase.js';
import { isSupabaseConfigured, ENV } from '../lib/env.js';

const num = (v) => {
  if (typeof v === 'string') {
    v = v.trim();
    // "8,432" o "8.432" con grupos de 3 dígitos = miles, no decimales
    if (/^\d{1,3}([.,\s]\d{3})+$/.test(v)) v = v.replace(/[.,\s]/g, '');
  }
  const n = typeof v === 'string' ? parseFloat(v.replace(',', '.')) : v;
  return Number.isFinite(n) ? n : undefined;
};

/** Normaliza lo que manda el Atajo (números como texto, comas decimales). */
export function parseHealth(p = {}) {
  const out = {};
  const ints = { steps: [0, 200000], hrv: [5, 300], heartRate: [25, 250], energy: [0, 20000] };
  for (const [k, [lo, hi]] of Object.entries(ints)) {
    const v = num(p[k]);
    if (v !== undefined && v >= lo && v <= hi) out[k] = Math.round(v);
  }
  const sleep = num(p.sleep);
  if (sleep !== undefined && sleep >= 0 && sleep <= 24) out.sleep = Math.round(sleep * 10) / 10;
  return out;
}

/**
 * Eventos del día. El Atajo puede mandar una lista [{ title, start, end }] o un
 * texto con una línea por evento ("09:30 Dentista").
 */
export function parseCalendar(p = {}) {
  let events = [];
  if (Array.isArray(p.events)) {
    events = p.events.map((e) => ({ title: String(e.title || '').trim(), start: String(e.start || '').trim(), end: String(e.end || '').trim() }));
  } else if (typeof p.events === 'string' || typeof p.text === 'string') {
    events = String(p.events ?? p.text).split('\n').map((line) => {
      const m = /^\s*(\d{1,2}[:.]\d{2})\s*(?:[-–]\s*(\d{1,2}[:.]\d{2}))?\s*(.*)$/.exec(line);
      return m ? { start: m[1].replace('.', ':'), end: (m[2] || '').replace('.', ':'), title: m[3].trim() } : { start: '', end: '', title: line.trim() };
    });
  }
  events = events.filter((e) => e.title).slice(0, 30).map((e) => ({ ...e, title: e.title.slice(0, 120) }));
  return { day: typeof p.date === 'string' ? p.date.slice(0, 10) : null, events };
}

/** Línea para el prompt del chat con la agenda de hoy. */
export function calendarForPrompt(calendar, today) {
  if (!calendar?.events?.length || (calendar.day && calendar.day !== today)) return '';
  const lines = calendar.events.map((e) => `- ${e.start ? `${e.start} ` : ''}${e.title}`);
  return `Agenda de hoy:\n${lines.join('\n')}`;
}

/** Próximo evento de hoy a partir de la hora dada ("HH:MM"). */
export function nextEvent(calendar, nowHHMM) {
  const events = calendar?.events || [];
  return events.find((e) => !e.start || e.start >= nowHHMM) || null;
}

/** Datos que la pantalla de Ajustes muestra para armar el Atajo. */
export function shortcutConfig(deviceId) {
  return {
    url: `${ENV.SUPABASE_URL}/rest/v1/phone_sync`,
    apikey: ENV.SUPABASE_KEY,
    deviceId,
    healthBody: `{"device_id":"${deviceId}","kind":"health","payload":{"steps":…,"sleep":…,"hrv":…,"heartRate":…}}`,
    calendarBody: `{"device_id":"${deviceId}","kind":"calendar","payload":{"date":"AAAA-MM-DD","events":"09:30 Dentista\\n14:00 Junta"}}`,
  };
}

let pulling = false;

/**
 * Recoge los envíos pendientes. Devuelve { health, calendar } con lo aplicado.
 * @param {(h: object) => void} applyHealth
 * @param {(c: object) => void} applyCalendar
 */
export async function pullPhoneSync(deviceId, applyHealth, applyCalendar) {
  if (pulling || !isSupabaseConfigured() || !supabase) return null;
  pulling = true;
  try {
    const { data, error } = await supabase
      .from('phone_sync')
      .select('id, kind, payload, created_at')
      .eq('device_id', deviceId)
      .order('created_at', { ascending: false })
      .limit(50);
    if (error || !data?.length) return null;

    const latest = (kind) => data.find((r) => r.kind === kind);
    const h = latest('health');
    const c = latest('calendar');
    const applied = {};
    if (h) {
      const health = parseHealth(h.payload);
      if (Object.keys(health).length) { applyHealth({ ...health, syncedAt: Date.parse(h.created_at) || Date.now() }); applied.health = health; }
    }
    if (c) {
      const calendar = parseCalendar(c.payload);
      applyCalendar({ ...calendar, syncedAt: Date.parse(c.created_at) || Date.now() });
      applied.calendar = calendar;
    }
    // Lo ya aplicado se borra: en la nube no queda un historial de tu salud
    await supabase.from('phone_sync').delete().in('id', data.map((r) => r.id));
    return applied;
  } catch (e) {
    console.warn('⚠️ MQA phone_sync:', e.message);
    return null;
  } finally {
    pulling = false;
  }
}
