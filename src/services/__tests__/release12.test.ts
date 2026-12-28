import { combos, ingredients } from '../../data/combos';
import { DISHES } from '../../data/dishes';
import { createInitializedDb } from '../../db/testing/testDb';
import { addMeal, deleteMeal, searchFoods } from '../../db/repositories';
import { loadParts, parseParts, visualCombos, visualParts } from '../../features/food/combinations';
import { estimateForLabel, rankEstimates, localSuggestions } from '../../features/food/estimate';
import { photoPreference, portionHistory } from '../photoHistory';
import { possibleSide } from '../vision/foodRecognition';
import { logPlate } from '../recipes';

const hit = (label: string, score = 0.65) => rankEstimates([{ label, score }])[0]!;

test('mantiene la etiqueta de platos sin receta exacta y propone alternativas aparte', () => {
  const main = hit('Arroz a la cubana');
  expect(main.estimate.seedKey).not.toBe('dish:arroz_marinero');
  expect(localSuggestions([main])[0]?.seedKey).toBe('dish:arroz_huevo');
  expect(main.score).toBe(0.65);
  expect(estimateForLabel('Shrimp Louie').category.key).toBe('ensalada');
  expect(estimateForLabel('Tea egg').seedKey).not.toBe('dish:omelette');
  expect(estimateForLabel('Caldo de queso').category.key).toBe('sopa');
  expect(estimateForLabel('Paella').seedKey).toBe('dish:arroz_marinero');
});

test('no infla la señal con duplicados o por la cantidad de etiquetas equivalentes', () => {
  const predictions = ['Fried rice', 'Fried_rice', 'Thai fried rice', 'Arroz chaufa', 'Yangzhou fried rice']
    .map(label => ({ label, score: 0.06 }));
  const ranked = rankEstimates([...predictions, { label: 'White rice', score: 0.21 }]);
  expect(ranked[0]?.estimate.seedKey).toBe('arroz_blanco_cocido');
  expect(ranked[1]?.score).toBeCloseTo(0.18);
  expect(localSuggestions([hit('Caldo de queso')])[0]?.seedKey).toBe('dish:locro_papa');
});

test('las alternativas de empanada y verde conservan la detección original', () => {
  expect(localSuggestions([hit('Empanada')], 2).map(e => e.seedKey)).toEqual(['dish:empanada_viento', 'dish:empanada_verde']);
  expect(localSuggestions([hit('Fried plantain')]).map(e => e.seedKey)).toContain('dish:tigrillo');
});

test('exige dos pistas distintas y descarta zonas débiles', () => {
  const rice = hit('White rice');
  const shrimp = hit('White boiled shrimp');
  expect(possibleSide(shrimp, rice)).toBe(true);
  expect(possibleSide(hit('White boiled shrimp', 0.28), rice)).toBe(false);
  expect(possibleSide(shrimp, hit('Pizza'))).toBe(false);
  expect(visualParts(rice, [hit('Fried shrimp')])).toEqual(['arroz', 'camaron_apanado']);
  expect(visualParts(rice, [hit('Fried fish')])).toEqual(['arroz', 'pescado_frito']);
  expect(visualParts(rice, [shrimp])).toEqual(['arroz', 'camaron']);
  expect(visualParts(rice, [hit('Fried egg')])).toEqual(['arroz', 'huevo']);
  expect(visualCombos(rice, [shrimp])[0]?.[0]).toBe('arroz_camaron');
  expect(visualCombos(rice, [rice])).toEqual([]);
  expect(visualCombos(hit('White rice', 0.06), [shrimp])).toEqual([]);
  expect(visualCombos(rice, [hit('Fried egg', 0.09)])).toEqual([]);
  expect(visualCombos(undefined, [shrimp])).toEqual([]);
});

test('las selecciones solo aceptan claves conocidas sin duplicados', () => {
  expect(parseParts('arroz,pollo')).toEqual(['arroz','pollo']);
  for (const parts of ['arroz,arroz','arroz,foo','constructor','__proto__',null,'']) expect(parseParts(parts)).toEqual([]);
});

test('las recetas del catálogo se derivan de ingredientes existentes y conservan su peso y aportes', async () => {
  const db = await createInitializedDb();
  try {
    const scaled = await loadParts(db, ['arroz','camaron','patacon'], 221.7);
    expect(scaled.reduce((sum, i) => sum + Number(i.amount), 0)).toBeCloseTo(221.7);
    expect(combos).toHaveLength(24);
    for (const [key, , , parts] of combos) {
      const lines = await loadParts(db, parts);
      const dish = DISHES.find(d => d.key === key)!;
      const grams = parts.reduce((sum, k) => sum + ingredients[k][2], 0);
      expect(dish.portions[0]?.[1]).toBe(grams);
      expect(lines).toHaveLength(parts.length);
      const energy = lines.reduce((n, i) => n + i.food.kcal100g * Number(i.amount), 0);
      expect(Math.abs(energy / grams - dish.n[0])).toBeLessThanOrEqual(0.051);
    }
  } finally { await db.delete(); }
});

test('encuentra nombres usados en Ecuador y registra las partes una sola vez', async () => {
  const db = await createInitializedDb();
  try {
    expect((await searchFoods(db, 'menestra de lentejas con pollo'))[0]?.seedKey).toBe('dish:menestra_pollo');
    expect((await searchFoods(db, 'arroz con frijol y carne')).map(x => x.seedKey)).toContain('dish:menestra_frejol');
    const draft = await loadParts(db, ['arroz','pollo','lenteja']);
    expect(await db.daily_meals.count()).toBe(0);
    const items = draft.map(({ food, amount }) => ({ food, grams: Number(amount) }));
    for (let i = 0; i < 2; i++) await logPlate(db, items, '2026-12-27', 'lunch', 'same', true);
    expect(await db.daily_meals.count()).toBe(3);
    expect((await db.daily_meals.toArray()).every(r => !r.photo_hint)).toBe(true);
  } finally { await db.delete(); }
});

test('un empate en las correcciones no da preferencia y borrar actualiza la mediana', async () => {
  const db = await createInitializedDb();
  try {
    const [rice, egg] = await loadParts(db, ['arroz','huevo']);
    const hint = 'dish:arroz_huevo';
    const save = (item: typeof rice, grams: number) => addMeal(db, {
      date: '2026-12-26', mealType: 'lunch', foodId: item!.food.id, foodName: item!.food.name,
      grams, entryMethod: 'photo', photoHint: hint, kcal: 100, proteinG: 4, carbsG: 12, fatG: 4,
    });
    await save(rice, 130); await save(rice, 150);
    expect(await portionHistory(db, rice!.food.id)).toBeNull();
    expect((await photoPreference(db, hint))?.preferred).toBe(true);
    await save(egg, 46); await save(egg, 46);
    expect((await photoPreference(db, hint))?.preferred).toBe(false);
    const last = await save(rice, 720);
    expect(await portionHistory(db, rice!.food.id)).toMatchObject({ grams: 150, count: 3 });
    expect((await photoPreference(db, hint))?.preferred).toBe(true);
    await deleteMeal(db, last);
    expect(await portionHistory(db, rice!.food.id)).toBeNull();
  } finally { await db.delete(); }
});
