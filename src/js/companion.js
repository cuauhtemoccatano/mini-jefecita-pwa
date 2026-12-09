/**
 * Voz de la compañera: saludos, frases escritas a mano y validación de lo
 * que dice el modelo antes de mostrarlo en una pantalla fija (Inicio).
 */

/** Fecha local AAAA-MM-DD (no UTC: a las 11 pm en México sigue siendo hoy). */
export function dayKey(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** mañana (5–12), tarde (12–19), noche (19–5) */
export function partOfDay(date = new Date()) {
  const h = date.getHours();
  if (h >= 5 && h < 12) return 'mañana';
  if (h >= 12 && h < 19) return 'tarde';
  return 'noche';
}

export function greeting(date = new Date()) {
  return { mañana: 'Buenos días', tarde: 'Buenas tardes', noche: 'Buenas noches' }[partOfDay(date)];
}

// Frases propias: se usan mientras el modelo carga o si lo que dice no pasa la validación.
const LINES = {
  mañana: [
    'Empecemos con calma. Un paso a la vez está bien.',
    'Hoy no tienes que hacerlo todo. Elige una cosa y empieza ahí.',
    'Respira hondo antes de arrancar. Aquí estoy.',
    'Que el día te encuentre con calma y con ganas.',
  ],
  tarde: [
    '¿Cómo va tu día? Si necesitas una pausa, tómala.',
    'Vas bien. Lo que falte puede esperar un momento.',
    'Un vaso de agua y un respiro te van a caer bien.',
    'Si algo te pesa, cuéntamelo. Para eso estoy.',
  ],
  noche: [
    'Ya hiciste suficiente por hoy. Descansa.',
    'Antes de dormir, ¿quieres escribir algo en tu diario?',
    'Suelta lo que no salió. Mañana es otro día.',
    'Gracias por cuidarte hoy. Que duermas bien.',
  ],
};

/** Frase escrita a mano, estable durante el mismo día y momento. */
export function authoredLine(date = new Date()) {
  const part = partOfDay(date);
  const list = LINES[part];
  const seed = [...dayKey(date)].reduce((n, c) => n + c.charCodeAt(0), 0);
  return list[seed % list.length];
}

const SPANISH_HINTS = /\b(el|la|los|las|de|que|y|en|un|una|tu|te|es|por|para|con|hoy|día|tus|mi|lo|se|no|más|bien|ti)\b/gi;

/**
 * Limpia y valida una frase del modelo. Devuelve la frase o null si no sirve.
 * Reglas: una o dos oraciones, 12–160 caracteres, sin listas ni marcas,
 * con suficientes palabras comunes en español y sin palabras inventadas largas.
 */
export function cleanCompanionLine(raw) {
  if (!raw || typeof raw !== 'string') return null;
  let text = raw
    .replace(/<[^>]*>/g, ' ')
    .replace(/[*_#`>]/g, '')
    .replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, '')
    .replace(/^["'«“\s-]+|["'»”\s]+$/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  // Quedarse con las dos primeras oraciones como máximo
  const sentences = text.match(/[^.!?¡¿]*[¡¿]?[^.!?]*[.!?]+/g);
  if (sentences && sentences.length) text = sentences.slice(0, 2).join(' ').replace(/\s+/g, ' ').trim();

  if (text.length < 12 || text.length > 160) return null;
  if (/\d|%|https?:|\bHRV\b|\bms\b/i.test(text)) return null; // sin cifras

  const words = text.split(/\s+/);
  if (words.length < 3) return null;
  const hits = (text.match(SPANISH_HINTS) || []).length;
  if (hits / words.length < 0.18) return null;
  // Palabras de más de 14 letras suelen ser inventadas por un modelo pequeño
  if (words.some((w) => w.replace(/[^\p{L}]/gu, '').length > 14)) return null;
  return text;
}

/** Modelos que hablan español con soltura suficiente para una pantalla fija. */
export function canSpeakOnHome(model) {
  if (!model?.modelId) return false;
  return !/SmolLM/i.test(model.modelId);
}
