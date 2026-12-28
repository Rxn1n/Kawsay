import Dexie from 'dexie';
import { KawsayDB, V5 as SCHEMA } from '../../db/db';
import { vi } from 'vitest';
import { addDays } from '../../core/dateUtils';
import { createBackup, parseBackup, restoreBackup, resetAllData } from '../../db/backup';
import { DISHES } from '../../data/dishes';
import { seedDishCatalog } from '../estimateFoods';
import { createTestDb, createInitializedDb } from '../../db/testing/testDb';
import { addMeal, getActiveAssessment, getProfile, listAssessments, searchFoods, upsertWeight } from '../../db/repositories';
import { estimateForLabel, localSuggestions, rankEstimates } from '../../features/food/estimate';
import { saveBodyEstimate, updateAssessment } from '../bodyService';
import { completeOnboarding } from '../planService';
import { recipeDetails, saveRecipe } from '../recipes';
import { loadDashboardData } from '../dashboardService';
import { logWater, waterStats } from '../water';
import { runWeeklyRegulationIfDue } from '../weeklyRegulation';

const today = '2026-11-29';
async function setup(age = 30) {
  const db = await createInitializedDb();
  await completeOnboarding(db, {
    age, sex: 'male', heightCm: 180, weightKg: 80, activityLevel: 'moderate', goal: 'cut', bodyFat: null,
  }, '2026-11-01');
  for (let i = -13; i <= 0; i++) await upsertWeight(db, addDays(today, i), 80);
  return db;
}

test('dos aperturas simultáneas generan una sola revisión', async () => {
  const db = await setup();
  await Promise.all([runWeeklyRegulationIfDue(db, today), runWeeklyRegulationIfDue(db, today)]);
  expect(await db.calorie_adjustments.count()).toBe(1);
});

test('fallo de escritura revierte el historial y permite reintentar', async () => {
  const db = await setup();
  const put = vi.spyOn(db.user_profile, 'put').mockRejectedValueOnce(new Error('interrupción'));
  await expect(runWeeklyRegulationIfDue(db, today)).rejects.toThrow('interrupción');
  put.mockRestore();
  expect(await db.calorie_adjustments.count()).toBe(0);
  expect((await runWeeklyRegulationIfDue(db, today)).result?.adjusted).toBe(true);
});

test('un perfil adolescente nuevo o importado no recibe ajustes de peso', async () => {
  const db = await setup(17);
  expect(await getProfile(db)).toMatchObject({ goal: 'maintain', targetKcal: null, autoAdjust: false, focus: 'agility' });
  await db.user_profile.update(1, { auto_adjust: 1, goal: 'cut' });
  expect((await runWeeklyRegulationIfDue(db, today)).autoAdjustEnabled).toBe(false);
  expect(await db.calorie_adjustments.count()).toBe(0);
});

test('un reintento de comida comparte id, una nueva acción conserva su propio registro', async () => {
  const db = await setup();
  const meal = { date: today, mealType: 'lunch', foodId: null, foodName: 'Arroz', grams: 100,
    kcal: 130, proteinG: 2, carbsG: 28, fatG: 0.2, entryMethod: 'quick_add' } as const;
  const ids = await Promise.all(['a', 'a', 'b'].map(id => addMeal(db, meal, id)));
  expect(ids[0]).toBe(ids[1]);
  expect(await db.daily_meals.count()).toBe(2);
  expect((await loadDashboardData(db, today))?.mealStats).toMatchObject({ entries: 2, distinct: 1, days: 1 });
});

test('rechaza un respaldo incompleto y una fecha imposible, acepta versión anterior', async () => {
  const db = await setup();
  const original = await createBackup(db);
  const old = JSON.parse(JSON.stringify(original));
  old.schemaVersion = 1;
  delete old.tables.hydration;
  await restoreBackup(db, parseBackup(JSON.stringify(old)));
  delete old.tables.weight_logs;
  expect(() => parseBackup(JSON.stringify(old))).toThrow();
  original.tables.user_profile[0]!.birth_date = '1996-02-31';
  await expect(restoreBackup(db, original)).rejects.toThrow();
  expect(await db.weight_logs.count()).toBe(15);
});

test('agua y recetas se conservan en el respaldo y las porciones usan el peso total', async () => {
  const db = await setup();
  const rice = (await searchFoods(db, 'arroz blanco'))[0]!;
  const egg = (await searchFoods(db, 'huevo entero'))[0]!;
  const id = await saveRecipe(db, 'Mi plato', [{ food: rice, grams: 200 }, { food: egg, grams: 100 }], 2);
  await logWater(db, today, 220);
  await logWater(db, today, 180);
  await logWater(db, addDays(today, -7), 100);
  await expect(logWater(db, today, -5)).rejects.toThrow();
  const backup = parseBackup(JSON.stringify(await createBackup(db)));
  await resetAllData(db);
  expect(await db.hydration.count()).toBe(0);
  await restoreBackup(db, backup);
  const recipe = (await db.food_catalog.get(id))!;
  expect(recipe.default_serving_g).toBe(150);
  expect(recipe.kcal_100g).toBeCloseTo((rice.kcal100g * 2 + egg.kcal100g) / 3);
  expect(recipeDetails(recipe.recipe_json!).items).toHaveLength(2);
  expect(await waterStats(db, today, 7)).toMatchObject({ todayMl: 400, loggedDays: 1, average: 400 });
  expect(await waterStats(db, today, 30)).toMatchObject({ loggedDays: 2, average: 250 });
});

test('varias evaluaciones, una sola activa, fecha anterior y activación manual', async () => {
  const db = await setup();
  const estimate = { method: 'navy', bodyFatPct: 20, lowPct: 16, highPct: 24, uncertaintyPct: 4 } as const;
  const first = await saveBodyEstimate(db, estimate, {}, today);
  await saveBodyEstimate(db, estimate, { activate: false, notes: 'control' }, today);
  const previous = await saveBodyEstimate(db, estimate, { measuredOn: '2026-10-04', measuredWeight: 81 }, today);
  expect((await getActiveAssessment(db))?.id).toBe(first);
  expect(await listAssessments(db)).toHaveLength(3);
  await updateAssessment(db, previous, 'activate', today);
  expect((await getActiveAssessment(db))?.weightKg).toBe(81);
  await expect(saveBodyEstimate(db, estimate, { measuredOn: '2026-12-01' }, today)).rejects.toThrow();
});

test('etiquetas y nombres regionales conservan el alimento correcto', async () => {
  const db = await setup();
  expect(estimateForLabel('Red beans and rice').seedKey).toBe('dish:arroz_menestra');
  expect(estimateForLabel('White boiled shrimp').seedKey).toBe('dish:camaron_cocido');
  expect(estimateForLabel('Granny Smith, apple').seedKey).toBe('manzana');
  expect((await searchFoods(db, 'encebolado'))[0]?.name).toBe('Encebollado');
  expect((await searchFoods(db, 'palta'))[0]?.seedKey).toBe('aguacate');
  expect(await searchFoods(db, 'mocktail')).toHaveLength(3);
});


test('propone alternativas ecuatorianas sin modificar la confianza del modelo', () => {
  const fish = rankEstimates([{ label: 'Ceviche', score: 0.98 }]);
  expect(localSuggestions(fish)[0]?.seedKey).toBe('dish:encebollado');
  expect(fish[0]?.score).toBe(0.98);
  expect(fish).toHaveLength(1);
  const rice = rankEstimates([{ label: 'Biryani', score: 0.34 }]);
  expect(localSuggestions(rice).map(e => e.seedKey)).toContain('dish:arroz_pollo');
});

test('no sustituye la base actual por un respaldo sin pesos o con receta dañada', async () => {
  const db = await setup();
  const backup = await createBackup(db);
  const empty = structuredClone(backup);
  empty.tables.weight_logs = [];
  await expect(restoreBackup(db, empty)).rejects.toThrow();
  backup.tables.food_catalog[0]!.recipe_json = '{}';
  await expect(restoreBackup(db, backup)).rejects.toThrow();
  expect(await db.weight_logs.count()).toBe(15);
});


test('la migración v1 conserva comidas previas sin identificador de reintento', async () => {
  const name = 'upgrade-test-' + Date.now();
  const legacy = new Dexie(name);
  const { hydration: omitted, meal_weeks, kage_link, check_ins, ...stores } = SCHEMA;
  expect(kage_link).toBe("id");
  expect([meal_weeks, check_ins]).toEqual(['id', 'id']);
  expect(omitted).toContain('logged_on');
  legacy.version(1).stores({ ...stores, daily_meals: '++id, eaten_on, food_id' });
  await legacy.table('daily_meals').bulkAdd([{ food_name: 'Manzana' }, { food_name: 'Pan' }]);
  legacy.close();
  const upgraded = new KawsayDB(name);
  await upgraded.open();
  expect(await upgraded.daily_meals.count()).toBe(2);
  expect(await upgraded.hydration.count()).toBe(0);
  await upgraded.delete();
});

test('dos aperturas iniciales comparten el catálogo sin repetir platos', async () => {
  const db = createTestDb();
  const changes = await Promise.all([seedDishCatalog(db), seedDishCatalog(db)]);
  expect(changes.sort((a,b) => a - b)).toEqual([0, DISHES.length]);
  expect(await db.food_catalog.count()).toBe(DISHES.length);
});
