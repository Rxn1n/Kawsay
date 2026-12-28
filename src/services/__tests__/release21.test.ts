import { createInitializedDb } from '../../db/testing/testDb';
import { addMeal, searchFoods } from '../../db/repositories';
import { combos, ingredientKeys } from '../../data/combos';
import { DISHES } from '../../data/dishes';
import { rankEstimates } from '../../features/food/estimate';
import { guidedOptions, plateHint, signalFor } from '../../features/food/recognition';
import { typedPlate } from '../../features/food/typedPlate';
import { loadParts, parseParts } from '../../features/food/combinations';
import { forgetPreference, photoPreference } from '../photoHistory';

const hit = (label: string, score = 0.65) => rankEstimates([{ label, score }])[0]!;

test.each([
  ['arroz, pollo asado y palta', ['arroz', 'pollo_asado', 'aguacate']],
  ['ARROZ CON MENESTRA DE FRÉJOLES Y CARNE ASADA', ['arroz', 'frejol', 'carne']],
  ['pescado frito + tostones', ['pescado_frito', 'patacon']],
  ['tigrillo y café con leche', ['tigrillo', 'cafe']],
  ['llapingachos con huevo frito y aguacate', ['llapingacho', 'huevo', 'aguacate']],
  ['choclo con queso y palta', ['choclo', 'aguacate']],
  ['pollo con patatas fritas', ['pollo', 'papas_fritas']],
] as const)('prepara un borrador completo para %s', (query, expected) => {
  expect(typedPlate(query)).toEqual(expected);
});

test('evita completar mezclas desconocidas, ambiguas o incompletas', () => {
  for (const query of ['arroz sin pollo', 'arroz con pollo y', 'arroz y pollo sin sal', 'arroz con arroz',
    'pollo y salsa desconocida', 'arroz y huevo', 'pollo/pescado', 'arroz 250 g y pollo', 'pan', 'constructor']) {
    expect(typedPlate(query)).toEqual([]);
  }
});

test('todas las opciones caben en el editor y las claves son únicas', () => {
  expect(parseParts(ingredientKeys.join(','))).toEqual(ingredientKeys);
  expect(new Set(DISHES.map(d => d.key)).size).toEqual(DISHES.length);
  expect(combos.every(c => new Set(c[3]).size === c[3].length)).toBe(true);
});

test('prioriza el plato exacto, respeta límites de palabra y acepta nombres alternativos', async () => {
  const db = await createInitializedDb();
  try {
    for (const [name, key] of [
      ['sopa de quinoa', 'dish:sopa_quinua'], ['cebichochos', 'dish:cevichocho'],
      ['papas fritas', 'dish:papas_fritas'], ['arroz con pollo', 'dish:arroz_pollo'],
      ['yapingachos', 'dish:llapingachos'], ['banano', 'platano_banana'],
      ['arroz con porotos y pollo rostizado', 'dish:menestra_pollo_asado'],
      ['empanada de viento', 'dish:empanada_viento'],
    ] as const) expect((await searchFoods(db, name))[0]?.seedKey, name).toBe(key);
    expect((await searchFoods(db, 'pan')).some(f => f.name.startsWith('Empanada'))).toBe(false);
    expect(await searchFoods(db, 'arroz con pollo y desconocido')).toHaveLength(0);
  } finally { await db.delete(); }
});

test('una diferencia pequeña, una categoría vaga y dos vistas contradictorias exigen revisar', () => {
  const pizza = hit('Pizza');
  expect(signalFor([pizza], true).clear).toBe(true);
  expect(signalFor([pizza, hit('Sushi', .62)], true).clear).toBe(false);
  expect(signalFor([pizza], false).clear).toBe(false);
  expect(signalFor([hit('Caldo de queso')]).clear).toBe(false);
  expect(signalFor([hit('Pozole'), hit('Ceviche', .14)], true).clear).toBe(false);
  expect(signalFor([]).clear).toBe(false);
  expect(guidedOptions([hit('Pozole', .04)], false)).toHaveLength(0);
});

test('las pistas locales son alternativas separadas y no modifican la detección', () => {
  const soup = hit('Pozole');
  expect(guidedOptions([soup], true).find(x => x.clue === 'Pescado y yuca')?.estimate.seedKey).toBe('dish:encebollado');
  expect(soup.estimate.seedKey).toBe('dish:pozole');
  expect(soup.score).toBe(.65);
  expect(guidedOptions([hit('Arroz con pollo')], true).some(x => x.estimate.seedKey === 'dish:arroz_pollo')).toBe(false);
  expect(guidedOptions([hit('Sushi')], true)).toHaveLength(0);
  expect(guidedOptions([hit('Falafel', .2)], false).map(o => o.estimate.seedKey)).toContain('dish:bolon');
  expect(guidedOptions([hit('Pizza')], true)).toHaveLength(0);
});

test('recuerda por acompañamiento y permite borrar solo el vínculo indicado', async () => {
  const db = await createInitializedDb();
  try {
    const ranked = [hit('White rice')];
    const fish = hit('Fried fish');
    const egg = hit('Fried egg');
    const hint = plateHint({ ranked, sides: [fish, egg] })!;
    expect(hint).toEqual(plateHint({ ranked, sides: [egg, fish] }));
    expect(plateHint({ ranked, sides: [hit('Fried egg', .04)] })).toBe('arroz_blanco_cocido');
    const other = plateHint({ ranked, sides: [egg] })!;
    const { food } = (await loadParts(db, ['arroz']))[0]!;
    for (const key of [hint, hint, other, 'area:' + hint]) {
      await addMeal(db, { date: '2026-12-27', mealType: 'lunch', foodId: food.id, foodName: food.name,
        grams: 90, entryMethod: 'photo', photoHint: key, kcal: 100, proteinG: 4, carbsG: 12, fatG: 4 });
    }
    expect(await photoPreference(db, hint)).toMatchObject({ count: 2, preferred: true });
    expect(await photoPreference(db, other)).toMatchObject({ count: 1, preferred: false });
    expect(await forgetPreference(db, hint)).toBe(2);
    expect(await photoPreference(db, hint)).toBeNull();
    expect(await photoPreference(db, hint, true)).toMatchObject({ count: 1 });
    expect(await photoPreference(db, other)).toMatchObject({ count: 1 });
    expect(await db.daily_meals.count()).toBe(4);
  } finally { await db.delete(); }
});
