import { dayKey } from './companion.js';

const KEY = 'mqa_exercise_history';

export function loadActivity() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY) || '[]');
    return Array.isArray(list) ? list.filter((e) => e && e.date && e.duration > 0) : [];
  } catch {
    return [];
  }
}

export function saveActivity(list) {
  localStorage.setItem(KEY, JSON.stringify(list));
}

/** Días seguidos con actividad, contando hasta hoy (o hasta ayer si hoy aún no hay registro). */
export function computeStreak(history, today = new Date()) {
  const days = new Set(history.map((e) => dayKey(new Date(e.date))));
  const cursor = new Date(today);
  if (!days.has(dayKey(cursor))) cursor.setDate(cursor.getDate() - 1);
  let streak = 0;
  while (days.has(dayKey(cursor))) {
    streak += 1;
    cursor.setDate(cursor.getDate() - 1);
  }
  return streak;
}

/** Los últimos 7 días (de más antiguo a hoy) con los minutos registrados en cada uno. */
export function lastSevenDays(history, today = new Date()) {
  const minutes = new Map();
  for (const e of history) {
    const k = dayKey(new Date(e.date));
    minutes.set(k, (minutes.get(k) || 0) + e.duration);
  }
  return Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today);
    d.setDate(d.getDate() - (6 - i));
    const key = dayKey(d);
    return {
      key,
      initial: d.toLocaleDateString('es-MX', { weekday: 'narrow' }).toUpperCase(),
      minutes: minutes.get(key) || 0,
      isToday: i === 6,
    };
  });
}

export function minutesToday(history, today = new Date()) {
  const k = dayKey(today);
  return history.filter((e) => dayKey(new Date(e.date)) === k).reduce((n, e) => n + e.duration, 0);
}
