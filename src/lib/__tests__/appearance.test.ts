import { expect, it } from 'vitest';
import { parseAppearance } from '../appearance';

const defaults = { palette: 'bosque', compact: false, still: false };

it('inicia en Bosque cuando aún no hay preferencias', () => {
  expect(parseAppearance(null)).toEqual(defaults);
});

it('tolera datos dañados o incompletos', () => {
  for (const data of ['{', 'null', '[]', 'false', '{"palette":"constructor","compact":"false","still":1}']) {
    expect(parseAppearance(data)).toEqual(defaults);
  }
});

it('conserva las opciones conocidas sin aceptar propiedades adicionales', () => {
  expect(parseAppearance('{"palette":"otra","still":true,"nota":123}')).toEqual({ ...defaults, still: true });
});

it.each(['bosque', 'paramo', 'inti'])('recupera el tema %s y ambos controles', palette => {
  const saved = { palette, compact: true, still: true };
  expect(parseAppearance(JSON.stringify(saved))).toEqual(saved);
});
