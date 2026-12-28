import { KawsayDB } from '../../db/db';
import { createInitializedDb } from '../../db/testing/testDb';
import { createBackup, restoreBackup, resetAllData, parseBackup } from '../../db/backup';
import { addMeal, deleteMeal, getFoodById, getMealsForDate, searchFoods, setFavorite } from '../../db/repositories';
import { photoPreference } from '../photoHistory';
import { focusRect, plateChoices } from '../../features/food/plate';
import { rankEstimates } from '../../features/food/estimate';
import { logPlate, readRecipe, removeRecipe, saveRecipe } from '../recipes';

const date = '2026-12-26';
async function fixture() {
  const db = await createInitializedDb();
  const rice = (await searchFoods(db, 'arroz blanco'))[0]!;
  const egg = (await searchFoods(db, 'huevo entero'))[0]!;
  const items = [{ food: rice, grams: 200 }, { food: egg, grams: 100 }];
  const id = await saveRecipe(db, 'Original', items, 2);
  return { db, id, items };
}

test('recorte cuadrado en los bordes de fotos verticales y apaisadas', () => {
  expect(focusRect(800, 400, { x: 0.5, y: 0.5, size: 0.5 })).toEqual({ left: 300, top: 100, side: 200 });
  expect(focusRect(400, 800, { x: 1, y: 1, size: 0.3 })).toEqual({ left: 280, top: 680, side: 120 });
  expect(focusRect(400, 800, { x: -1, y: 0, size: 2 })).toEqual({ left: 0, top: 0, side: 400 });
  expect(() => focusRect(0, 200, { x: 0, y: 0, size: 1 })).toThrow();
});

test('las alternativas regionales y los ingredientes posibles se distinguen de las detecciones', () => {
  const ranked = rankEstimates([{ label: 'Chicken rice', score: 0.43 }]);
  const food = plateChoices(ranked, ranked);
  expect(food.matches).toEqual(['dish:arroz_pollo']);
  expect(food.alternatives).toContain('arroz_blanco_cocido');
  expect(food.alternatives).toContain('pollo_pechuga_cocida');
  expect(plateChoices([])).toEqual({ matches: [], alternatives: [] });
});

test('el mismo registro simultáneo se procesa una sola vez y cada ingrediente se guarda por separado', async () => {
  const { db, items } = await fixture();
  const save = () => logPlate(db, items, date, 'lunch', 'prueba');
  await Promise.all([save(), save()]);
  expect(await getMealsForDate(db, date)).toHaveLength(2);
  expect((await getFoodById(db, items[0]!.food.id))?.useCount).toBe(1);
  await logPlate(db, items, date, 'dinner', 'otra');
  expect(await db.daily_meals.count()).toBe(4);
});

test('una cantidad inválida al final revierte todo el plato y los contadores', async () => {
  const { db, items } = await fixture();
  items[1]!.grams = Number.NaN;
  await expect(logPlate(db, items, date, 'lunch', 'prueba')).rejects.toThrow();
  expect(await db.daily_meals.count()).toBe(0);
  expect((await getFoodById(db, items[0]!.food.id))?.useCount).toBe(0);
});

test('edición y duplicado mantienen el diario y los favoritos de la receta original', async () => {
  const { db, id, items } = await fixture();
  await setFavorite(db, id, true);
  const meal = (await getFoodById(db, id))!;
  await logPlate(db, [{ food: meal, grams: 150 }], date, 'snack', 'primera');
  const before = await getMealsForDate(db, date);
  const original = await readRecipe(db, id);
  const copy = await saveRecipe(db, 'Copia', original.ingredients, 3);
  await saveRecipe(db, 'Nueva', items, 1, original.row);
  expect(await getFoodById(db, id)).toMatchObject({ name: 'Nueva', defaultServingG: 300, isFavorite: true, useCount: 1 });
  expect(await getFoodById(db, copy)).toMatchObject({ name: 'Copia', defaultServingG: 100, isFavorite: false });
  expect(await getMealsForDate(db, date)).toEqual(before);
  await removeRecipe(db, (await readRecipe(db, id)).row);
  expect((await getMealsForDate(db, date))[0]).toMatchObject({ foodName: 'Original', foodId: null, kcal: before[0]!.kcal });
  expect(await getFoodById(db, id)).toBeNull();
});

test('dos conexiones no pueden sobrescribir la misma revisión', async () => {
  const { db, id, items } = await fixture();
  const other = new KawsayDB(db.name);
  try {
    const a = await readRecipe(db, id);
    const b = await readRecipe(other, id);
    await saveRecipe(other, 'Cambio', items, 2, b.row);
    await expect(saveRecipe(db, 'Antigua', items, 2, a.row)).rejects.toThrow('otra ventana');
    await expect(removeRecipe(db, a.row)).rejects.toThrow('otra ventana');
    expect((await readRecipe(db, id)).row.name).toBe('Cambio');
  } finally {
    other.close();
  }
});

test('impide ciclos y eliminar una receta de la que depende otra', async () => {
  const { db, id } = await fixture();
  const first = (await readRecipe(db, id)).row;
  const parent = await saveRecipe(db, 'Combo', [{ food: (await getFoodById(db, id))!, grams: 100 }], 1);
  await expect(removeRecipe(db, first)).rejects.toThrow('Combo');
  await expect(saveRecipe(db, 'Ciclo', [{ food: (await getFoodById(db, parent))!, grams: 100 }], 1, first)).rejects.toThrow('sí misma');
});

test('el respaldo recupera recetas y pistas locales de zonas sin incluir imágenes', async () => {
  const { db, items, id } = await fixture();
  const { completeOnboarding } = await import('../planService');
  await completeOnboarding(db, {
    age: 25, sex: 'male', heightCm: 180, weightKg: 80, activityLevel: 'moderate', goal: 'maintain', bodyFat: null,
  }, '2026-11-01');
  await logPlate(db, [{ ...items[0]!, hint: 'dish:arroz_pollo' }], date, 'dinner', 'zona', true);
  const json = JSON.stringify(await createBackup(db));
  expect(json).not.toContain('data:image');
  await resetAllData(db);
  await restoreBackup(db, parseBackup(json));
  expect((await db.daily_meals.toArray())[0]?.photo_hint).toBe('area:dish:arroz_pollo');
  expect((await photoPreference(db, 'dish:arroz_pollo', true))?.food.id).toBe(items[0]!.food.id);
  expect(await photoPreference(db, 'dish:arroz_pollo')).toBeNull();
  expect((await readRecipe(db, id)).ingredients).toHaveLength(2);
});

test('prioriza la elección más frecuente, desempata con la más reciente y respeta borrados', async () => {
  const { db, items } = await fixture();
  const [first, second] = [items[0]!.food, items[1]!.food];
  const hint = 'dish:arroz_pollo';
  const record = (food: typeof first, photoHint = hint) => addMeal(db, {
    date, mealType: 'lunch', foodId: food.id, foodName: food.name, grams: 100, entryMethod: 'photo',
    photoHint, kcal: food.kcal100g, proteinG: food.protein100g, carbsG: food.carbs100g, fatG: food.fat100g,
  });
  await record(first);
  const repeat = await record(first);
  await record(second);
  await record(second, 'area:' + hint);
  expect(await photoPreference(db, hint)).toMatchObject({ food: { id: first.id }, count: 2 });
  expect(await photoPreference(db, hint, true)).toMatchObject({ food: { id: second.id }, count: 1 });
  await deleteMeal(db, repeat);
  expect((await photoPreference(db, hint))?.food.id).toBe(second.id);
  expect(await photoPreference(db, undefined)).toBeNull();
  await db.daily_meals.clear();
  expect(await photoPreference(db, hint)).toBeNull();
});

test('las recetas eliminadas dejan de aparecer en el historial de reconocimiento', async () => {
  const { db, id } = await fixture();
  const food = (await getFoodById(db, id))!;
  const hint = 'dish:arroz_pollo';
  await logPlate(db, [{ food, grams: 150, hint }], date, 'dinner', 'area-1', true);
  expect((await photoPreference(db, hint, true))?.food.id).toBe(id);
  await removeRecipe(db, (await readRecipe(db, id)).row);
  expect(await photoPreference(db, hint, true)).toBeNull();
  expect((await getMealsForDate(db, date))[0]?.foodName).toBe(food.name);
});

test('una receta circular o incompleta no reemplaza los datos del teléfono', async () => {
  const { db, id } = await fixture();
  const backup = await createBackup(db);
  const row = backup.tables.food_catalog.find(f => f.id === id)!;
  const data = JSON.parse(String(row.recipe_json));
  data.items[0].foodId = id;
  row.recipe_json = JSON.stringify(data);
  await expect(restoreBackup(db, backup)).rejects.toThrow('circulares');
  data.items[0].foodId = 999999;
  row.recipe_json = JSON.stringify(data);
  await expect(restoreBackup(db, backup)).rejects.toThrow('ausentes');
  expect((await readRecipe(db, id)).ingredients).toHaveLength(2);
});
