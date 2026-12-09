import { describe, it, expect } from 'vitest';
import { explicitFact, looksPersonal, parseExtracted, mergeFacts, factsForPrompt, MAX_FACTS } from '../js/memory';

describe('memoria', () => {
  it('detecta "recuerda que…"', () => {
    expect(explicitFact('Recuerda que mi hermana se llama Ana')).toBe('Su hermana se llama Ana');
    expect(explicitFact('acuérdate de que el viernes tengo dentista.')).toBe('El viernes tiene dentista');
    expect(explicitFact('¿Qué recuerdas de mí?')).toBeNull();
    expect(explicitFact('hola')).toBeNull();
  });

  it('solo intenta aprender de mensajes personales', () => {
    expect(looksPersonal('Mi hermana Ana vive en Monterrey')).toBe(true);
    expect(looksPersonal('¿Qué hora es en Tokio ahora?')).toBe(false);
    expect(looksPersonal('hola')).toBe(false);
  });

  it('filtra la salida del modelo', () => {
    const msg = 'Me peleé con mi hermana Ana porque no quiere ir a Monterrey';
    expect(parseExtracted('NADA', msg)).toEqual([]);
    expect(parseExtracted('- Tiene una hermana llamada Ana\n- ¿Por qué?\n- Le gusta el fútbol\n- Ana vive lejos.', msg))
      .toEqual(['Tiene una hermana llamada Ana']);
  });

  it('descarta lo que el modelo inventa', () => {
    const msg = 'Estoy nervioso porque el viernes tengo una entrevista de trabajo en una escuela de música';
    const raw = '- Cuauhtémoc está nervioso por la entrevista de trabajo\n- Trabaja como profesor de música en una escuela de música\n- Disfruta de la música clásica y la';
    expect(parseExtracted(raw, msg, 'Cuauhtémoc')).toEqual(['Cuauhtémoc está nervioso por la entrevista de trabajo']);
  });

  it('no duplica y respeta el tope', () => {
    const a = mergeFacts([], ['Tiene una hermana, Ana'], 1);
    const b = mergeFacts(a.facts, ['tiene una hermana ana', 'Trabaja en una escuela'], 2);
    expect(b.added.map((f) => f.text)).toEqual(['Trabaja en una escuela']);
    const many = mergeFacts([], Array.from({ length: 80 }, (_, i) => `Dato número ${i}`));
    expect(many.facts).toHaveLength(MAX_FACTS);
  });

  it('pone primero los datos relacionados con el mensaje', () => {
    const facts = [{ id: 1, text: 'Trabaja en una escuela' }, { id: 2, text: 'Su hermana se llama Ana' }];
    const p = factsForPrompt(facts, 'estoy triste por mi hermana');
    expect(p.indexOf('Ana')).toBeLessThan(p.indexOf('escuela'));
    expect(factsForPrompt([], 'x')).toBe('');
  });
});
