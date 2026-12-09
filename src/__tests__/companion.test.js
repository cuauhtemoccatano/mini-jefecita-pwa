import { describe, it, expect } from 'vitest';
import { cleanCompanionLine, canSpeakOnHome, authoredLine, dayKey, partOfDay } from '../js/companion.js';
import { computeStreak, lastSevenDays } from '../js/activity.js';

describe('cleanCompanionLine', () => {
  it('acepta una frase cálida en español', () => {
    expect(cleanCompanionLine('"Hoy es un buen día para cuidarte un poco más."')).toBe('Hoy es un buen día para cuidarte un poco más.');
  });
  it('se queda con dos oraciones como máximo', () => {
    const out = cleanCompanionLine('Respira hondo. Vas bien. No te presiones de más. Aquí estoy.');
    expect(out).toBe('Respira hondo. Vas bien.');
  });
  it('rechaza palabras inventadas largas (modelo pequeño)', () => {
    expect(cleanCompanionLine('Cuauhtémolórioestrafalario no pueden ser osolas, nada tejle con la luz.')).toBeNull();
  });
  it('rechaza texto en inglés', () => {
    expect(cleanCompanionLine('Keep going, you are doing great today and every day.')).toBeNull();
  });
  it('rechaza cifras técnicas y textos demasiado largos', () => {
    expect(cleanCompanionLine('Tu HRV de 42 ms indica que hoy necesitas descanso.')).toBeNull();
    expect(cleanCompanionLine('a'.repeat(200))).toBeNull();
  });
});

describe('voz en Inicio', () => {
  it('SmolLM2 no habla en Inicio', () => {
    expect(canSpeakOnHome({ modelId: 'onnx-community/SmolLM2-135M-Instruct-ONNX-MHA' })).toBe(false);
    expect(canSpeakOnHome({ modelId: 'onnx-community/Qwen2.5-0.5B-Instruct' })).toBe(true);
  });
  it('la frase escrita a mano es estable en el mismo día', () => {
    const d = new Date(2026, 11, 9, 21, 0);
    expect(partOfDay(d)).toBe('noche');
    expect(authoredLine(d)).toBe(authoredLine(new Date(2026, 11, 9, 23, 30)));
  });
});

describe('racha de actividad', () => {
  const today = new Date(2026, 11, 9, 10);
  const at = (daysAgo) => new Date(2026, 11, 9 - daysAgo, 8).toISOString();
  it('cuenta días distintos, no registros', () => {
    expect(computeStreak([{ duration: 10, date: at(0) }, { duration: 20, date: at(0) }, { duration: 5, date: at(1) }], today)).toBe(2);
  });
  it('si hoy no hay registro, la racha sigue viva desde ayer', () => {
    expect(computeStreak([{ duration: 10, date: at(1) }, { duration: 10, date: at(2) }], today)).toBe(2);
  });
  it('un día vacío corta la racha', () => {
    expect(computeStreak([{ duration: 10, date: at(0) }, { duration: 10, date: at(2) }], today)).toBe(1);
    expect(computeStreak([], today)).toBe(0);
  });
  it('la semana termina hoy', () => {
    const week = lastSevenDays([{ duration: 30, date: at(0) }], today);
    expect(week).toHaveLength(7);
    expect(week[6]).toMatchObject({ key: dayKey(today), minutes: 30, isToday: true });
  });
});
