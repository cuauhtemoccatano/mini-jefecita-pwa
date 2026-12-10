/**
 * El diario está protegido con Face ID. La IA solo lo lee mientras la persona lo
 * desbloqueó hace poco (store.diaryAccessUntil). Fuera de esa ventana no entra
 * nada del diario al prompt, ni local ni desde la memoria en la nube.
 */
export const DIARY_KEY = 'mqa_journal_entries';

export function loadDiary(storage = localStorage) {
  try { return JSON.parse(storage.getItem(DIARY_KEY) || '[]'); } catch { return []; }
}

export function diaryOpen(until, now = Date.now()) {
  return until > now;
}

/** Últimas entradas, de la más vieja a la más nueva, recortadas para el prompt. */
export function diaryForPrompt(entries, { max = 5, maxChars = 1200 } = {}) {
  if (!entries?.length) return '';
  const lines = [];
  let used = 0;
  for (const e of entries.slice(-max).reverse()) {
    const d = new Date(e.date).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });
    const text = e.text.length > 400 ? `${e.text.slice(0, 400)}…` : e.text;
    if (used + text.length > maxChars) break;
    lines.unshift(`- ${d}: ${text}`);
    used += text.length;
  }
  return `La persona te dejó leer su diario. Últimas entradas:\n${lines.join('\n')}\nComéntalo con tacto y sin juzgar; no lo cites completo.`;
}

/** Quita las memorias de tipo diario cuando el diario está cerrado. */
export function filterDiaryMemories(memories, open) {
  return open ? memories : memories.filter((m) => m.type !== 'journal');
}
