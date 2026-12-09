import { describe, it, expect } from 'vitest';
import { parseHealth, parseCalendar, calendarForPrompt, nextEvent } from '../js/phone_sync';

describe('phone_sync', () => {
  it('salud: acepta texto con coma decimal y descarta valores absurdos', () => {
    expect(parseHealth({ steps: '8.432', sleep: '7,5', hrv: '42', heartRate: 999 }))
      .toEqual({ steps: 8432, sleep: 7.5, hrv: 42 });
    expect(parseHealth({ steps: '12,005' })).toEqual({ steps: 12005 });
    expect(parseHealth({ steps: 8432 })).toEqual({ steps: 8432 });
  });

  it('calendario: texto con una línea por evento', () => {
    const c = parseCalendar({ date: '2026-12-09', events: '09:30 Dentista\n14.00-15:00 Junta\nCumpleaños de Ana' });
    expect(c.day).toBe('2026-12-09');
    expect(c.events).toEqual([
      { start: '09:30', end: '', title: 'Dentista' },
      { start: '14:00', end: '15:00', title: 'Junta' },
      { start: '', end: '', title: 'Cumpleaños de Ana' },
    ]);
  });

  it('calendario: lista y prompt solo del día', () => {
    const c = parseCalendar({ date: '2026-12-09', events: [{ title: 'Yoga', start: '07:00' }] });
    expect(calendarForPrompt(c, '2026-12-09')).toContain('07:00 Yoga');
    expect(calendarForPrompt(c, '2026-12-10')).toBe('');
    expect(nextEvent(c, '08:00')).toBeNull();
    expect(nextEvent(c, '06:00').title).toBe('Yoga');
  });
});
