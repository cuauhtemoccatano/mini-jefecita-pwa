/**
 * Memoria del chat: "cosas que sé de ti".
 *
 * Datos duraderos del usuario (familia, trabajo, gustos, lo que le preocupa) que se
 * guardan en el dispositivo (userData.facts) y se le dan a la IA en cada respuesta.
 * Llegan de dos formas:
 *  · explícita: "recuerda que mi hermana se llama Ana",
 *  · automática: tras cada conversación, el modelo local extrae datos del mensaje
 *    del usuario (con filtros, porque los modelos pequeños a veces inventan).
 * Todo es editable en Ajustes.
 */

export const MAX_FACTS = 60;
const MAX_IN_PROMPT = 12;

const STOP = new Set('a al algo como con de del el ella ello en es esa ese eso esta este esto fue ha hay la las le les lo los me mi mis muy no nos o para pero por que se si sin su sus te tengo ti tu tus un una uno y ya yo'.split(' '));

// Verbos de enlace que el modelo agrega al redactar ("tiene una hermana llamada…")
const GLUE = new Set('tiene llama llamada llamado esta trabaja vive gusta gustan siente sentia quiere porque cuando'.split(' '));

export const normalize = (s) => s.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-zñ0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
const words = (s) => normalize(s).split(' ').filter((w) => w.length > 2 && !STOP.has(w));

/** "Recuerda que …" / "No olvides que …" → el dato a guardar, o null. */
export function explicitFact(message) {
  const m = /^\s*(?:por favor,?\s*)?(?:recuerda|acu[eé]rdate(?: de)?|no (?:te )?olvides(?: de)?|apunta|guarda)\s+(?:que\s+)?(.{4,200})$/i.exec(message);
  if (!m) return null;
  const text = toThirdPerson(m[1].trim().replace(/[.!\s]+$/, ''));
  return text ? text[0].toUpperCase() + text.slice(1) : null;
}

/** "mi hermana se llama Ana" → "su hermana se llama Ana" (para que la IA no se confunda). */
export function toThirdPerson(text) {
  const swaps = [
    [/\bmis\b/gi, 'sus'], [/\bmi\b/gi, 'su'], [/\bme gusta\b/gi, 'le gusta'], [/\bme gustan\b/gi, 'le gustan'],
    [/\btengo\b/gi, 'tiene'], [/\bsoy\b/gi, 'es'], [/\bestoy\b/gi, 'está'], [/\bvivo\b/gi, 'vive'],
    [/\btrabajo en\b/gi, 'trabaja en'], [/\bestudio\b/gi, 'estudia'], [/\bprefiero\b/gi, 'prefiere'],
    [/\bodio\b/gi, 'odia'], [/\bconmigo\b/gi, 'con él o ella'],
  ];
  return swaps.reduce((t, [re, to]) => t.replace(re, to), text);
}

/** ¿Vale la pena pedirle al modelo que extraiga datos de este mensaje? */
export function looksPersonal(message) {
  if (message.length < 15) return false;
  return /\b(mi|mis|me|yo|tengo|soy|estoy|trabajo|vivo|estudio|me gusta|odio|prefiero|mam[aá]|pap[aá]|herman[oa]|hij[oa]|espos[oa]|novi[oa]|pareja)\b/i.test(message);
}

/** Prompt para extraer datos duraderos del mensaje del usuario. */
export function extractionPrompt(name, message) {
  return `Lee el mensaje de ${name} y anota solo datos personales que sigan siendo ciertos en el futuro (familia, trabajo, salud, gustos, metas). Escribe cada dato en una línea corta, en tercera persona, empezando con "- ". Si no hay ninguno, escribe solo: NADA.\n\nMensaje: "${message}"\n\nDatos:`;
}

/** Limpia la salida del modelo: líneas plausibles, sin preguntas ni relleno. */
export function parseExtracted(raw, message, name = '') {
  if (!raw || /^\s*nada\b/i.test(raw)) return [];
  const source = new Set([...words(message), ...words(toThirdPerson(message))]);
  const own = new Set(words(name));
  // Raíz corta para que "trabajo" y "trabaja" cuenten igual
  const stem = (w) => w.slice(0, 5);
  const stems = new Set([...source].map(stem));
  return raw.split('\n')
    .map((l) => l.replace(/^\s*[-*•\d.)]+\s*/, '').trim().replace(/\.$/, ''))
    .filter((l) => l.length >= 8 && l.length <= 120)
    .filter((l) => !/[?¿]|nada|no hay|mensaje|usuario|asistente/i.test(l))
    // Línea cortada por el límite de tokens
    .filter((l) => !STOP.has(normalize(l).split(' ').pop()))
    // Debe apoyarse en el mensaje: todas sus palabras con contenido salen de ahí
    // (los modelos pequeños añaden profesiones o gustos que nadie mencionó)
    .filter((l) => {
      const ws = words(l).filter((w) => !own.has(w) && !GLUE.has(w));
      return ws.length > 0 && ws.every((w) => source.has(w) || stems.has(stem(w)));
    })
    .slice(0, 3);
}

/** Agrega datos sin duplicar (por texto normalizado) y con tope. */
export function mergeFacts(facts = [], texts = [], now = Date.now()) {
  const seen = new Set(facts.map((f) => normalize(f.text)));
  const added = [];
  for (const text of texts) {
    const key = normalize(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    added.push({ id: `${now}-${added.length}`, text, at: now });
  }
  return { facts: [...facts, ...added].slice(-MAX_FACTS), added };
}

/** Los datos más útiles para este mensaje: los que comparten palabras, luego los recientes. */
export function factsForPrompt(facts = [], message = '') {
  if (!facts.length) return '';
  const q = new Set(words(message));
  const scored = facts.map((f, i) => ({ f, score: words(f.text).filter((w) => q.has(w)).length * 10 + i / facts.length }));
  const chosen = scored.sort((a, b) => b.score - a.score).slice(0, MAX_IN_PROMPT).map((s) => s.f);
  return `Lo que sabes de esta persona (úsalo con naturalidad, no lo repitas todo):\n${chosen.map((f) => `- ${f.text}`).join('\n')}`;
}
