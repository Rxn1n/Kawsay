import Dexie from 'dexie';
import { allocate, weekShortages, type Lot } from '../../core/pantry';
import { createBackup, resetAllData, parseBackup, restoreBackup } from '../../db/backup';
import { KawsayDB, V5 } from '../../db/db';
import { addMeal, deleteMeal } from '../../db/repositories';
import { createInitializedDb } from '../../db/testing/testDb';
import { loadParts } from '../../features/food/combinations';
import { emptyWeek, slot } from '../../features/planner/week';
import { saveLot, removeLot, pantryIdeas, recordWithStock } from '../pantry';
import { saveRecipe, logPlate } from '../recipes';
import { completeOnboarding } from '../planService';

const date = '2026-12-28';
const part = { foodId: 1, grams: 125 };
const lot: Lot = { id: 'lote', food_id: 1, grams: 100, expires: date };

async function setup() {
  const db = await createInitializedDb();
  const [rice, egg] = await loadParts(db, ['arroz', 'huevo']);
  const foodId = rice!.food.id;
  const input = [{ foodId, grams: 125 }];
  const record = (key: string, id = foodId, grams = 125) => addMeal(db, {
    date, mealType: 'lunch', foodId: id, foodName: 'Prueba', entryMethod: 'search',
    grams, kcal: 120, carbsG: 20, proteinG: 5, fatG: 2,
  }, key);
  const log = (key: string, yes = true) => recordWithStock(db, input, key, false,
    () => record(key), () => yes, date);
  return { db, rice: rice!.food, egg: egg!.food, foodId, input, record, log };
}

test('da prioridad a la caducidad más cercana y evita contar dos veces un lote', () => {
  const lots = [{ ...lot, id: 'abierto', expires: null }, { ...lot, id: 'viejo', expires: '2026-12-27' }, lot];
  const result = allocate(lots, [0, 1].map(index => ({ ...part, date, index })));
  expect(result.used.map(u => [u.lot.id, u.grams])).toEqual([['lote', 100], ['abierto', 25], ['abierto', 75]]);
  expect(result.missing).toEqual([{ ...part, grams: 50 }]);
  expect(lots[0]!.grams).toBe(100);
});

test('compras asigna por día, descarta comida pasada y registrada y respeta las fechas', () => {
  const week = emptyWeek();
  for (const d of ['2026-12-29', date, '2026-12-27', '2026-12-30']) {
    week.meals[slot(d, 'lunch')] = { name: 'Menú', note: '', items: [{ ...part, grams: 60 }] };
  }
  const logged = new Set([slot('2026-12-30', 'lunch')]);
  expect(weekShortages(week, logged, [lot], date)).toEqual([{ foodId: 1, grams: 60 }]);
  expect(weekShortages(week, logged, [{ ...lot, expires: null }], date)).toEqual([{ foodId: 1, grams: 20 }]);
});

test('valida los lotes y rechaza sobrescribir cambios de otra pestaña', async () => {
  const { db, foodId } = await setup();
  try {
    for (const grams of [-5, 0, NaN, Infinity, 2.36]) await expect(saveLot(db, foodId, grams, date)).rejects.toThrow();
    await expect(saveLot(db, foodId, 90, '2026-02-29')).rejects.toThrow();
    const original = await saveLot(db, foodId, 0.5, null);
    await saveLot(db, foodId, 80, date, original);
    await expect(removeLot(db, original)).rejects.toThrow(/otra ventana/);
    expect((await db.pantry_lots.get(original.id))?.grams).toBe(80);
  } finally { await db.delete(); }
});

test('sin confirmación registra solo en el diario y nunca vuelve a descontar ese registro', async () => {
  const { db, foodId, log } = await setup();
  try {
    await saveLot(db, foodId, 200, null);
    await log('a', false);
    await log('a');
    expect(await db.daily_meals.count()).toBe(1);
    expect(await db.pantry_moves.count()).toBe(0);
    expect((await db.pantry_lots.toArray())[0]?.grams).toBe(200);
  } finally { await db.delete(); }
});

test('dos confirmaciones concurrentes descuentan una sola vez y deshacer recupera ambos lotes', async () => {
  const { db, foodId, log } = await setup();
  try {
    const a = await saveLot(db, foodId, 80, date);
    const b = await saveLot(db, foodId, 90, null);
    await Promise.all([log('doble'), log('doble')]);
    expect(await db.pantry_lots.get(a.id)).toBeUndefined();
    expect((await db.pantry_lots.get(b.id))?.grams).toBe(45);
    expect(await db.pantry_moves.count()).toBe(2);
    const [entry] = await db.daily_meals.toArray();
    await deleteMeal(db, entry!.id);
    await deleteMeal(db, entry!.id);
    expect(await db.pantry_lots.get(a.id)).toEqual(a);
    expect(await db.pantry_lots.get(b.id)).toEqual(b);
    expect(await db.pantry_moves.count()).toBe(0);
  } finally { await db.delete(); }
});

test('si falla la escritura del descuento se revierte también el diario', async () => {
  const { db, foodId, log } = await setup();
  try {
    const a = await saveLot(db, foodId, 25, date);
    db.pantry_moves.hook('creating', () => { throw new Error('fallo de escritura'); });
    await expect(log('fallo')).rejects.toThrow(/fallo de escritura/);
    expect(await db.daily_meals.count()).toBe(0);
    expect(await db.pantry_lots.get(a.id)).toEqual(a);
  } finally { await db.delete(); }
});

test('las recetas anidadas descuentan la proporción servida y no el total', async () => {
  const { db, rice, egg, record } = await setup();
  try {
    const id = await saveRecipe(db, 'Mi arroz', [{ food: rice, grams: 300 }, { food: egg, grams: 100 }], 2);
    const { getFoodById } = await import('../../db/repositories');
    const nested = await saveRecipe(db, 'Mi plato', [{ food: (await getFoodById(db, id))!, grams: 200 }], 1);
    const a = await saveLot(db, rice.id, 150, date);
    const b = await saveLot(db, egg.id, 50, null);
    const ideas = await pantryIdeas(db, [a, b], date);
    expect(ideas.find(i => i.meal.name === 'Mi plato')?.missing).toEqual([]);
    await recordWithStock(db, [{ foodId: nested, grams: 100 }], 'nested', false,
      () => record('nested', nested, 100), () => true, date);
    expect((await db.pantry_lots.get(a.id))?.grams).toBe(75);
    expect((await db.pantry_lots.get(b.id))?.grams).toBe(25);
  } finally { await db.delete(); }
});

test('quitar una línea de un plato devuelve solo lo descontado en esa línea', async () => {
  const { db, rice } = await setup();
  try {
    await saveLot(db, rice.id, 80, null);
    const items = [50, 50].map(grams => ({ food: rice, grams }));
    await recordWithStock(db, items.map(i => ({ foodId: rice.id, grams: i.grams })), 'dos', true,
      () => logPlate(db, items, date, 'lunch', 'dos'), () => true, date);
    expect(await db.pantry_lots.count()).toBe(0);
    const rows = await db.daily_meals.toArray();
    await deleteMeal(db, rows[1]!.id);
    expect((await db.pantry_lots.toArray())[0]?.grams).toBe(30);
  } finally { await db.delete(); }
});

test('migra desde v5 con el catálogo intacto', async () => {
  const name = 'pantry-v5-' + Date.now();
  const old = new Dexie(name);
  old.version(5).stores(V5);
  await old.table('food_catalog').add({ name: 'Prueba' });
  old.close();
  const db = new KawsayDB(name);
  try {
    await db.open();
    expect(db.verno).toBe(6);
    expect(await db.food_catalog.count()).toBe(1);
    expect(await db.pantry_lots.count()).toBe(0);
  } finally { await db.delete(); }
});

test('respalda y restaura inventario y movimientos, detecta referencias rotas y admite v5', async () => {
  const { db, foodId, log } = await setup();
  try {
    await completeOnboarding(db, { age: 17, sex: 'male', heightCm: 170, weightKg: 65,
      activityLevel: 'moderate', goal: 'maintain', bodyFat: null }, '2026-11-01');
    const a = await saveLot(db, foodId, 150, date);
    await log('copia');
    const backup = await createBackup(db);
    await resetAllData(db);
    expect(await db.pantry_lots.count()).toBe(0);
    expect(await db.pantry_moves.count()).toBe(0);
    await restoreBackup(db, parseBackup(JSON.stringify(backup)));
    const bad = structuredClone(backup);
    bad.tables.pantry_moves[0]!.meal_id = 99999;
    await expect(restoreBackup(db, bad)).rejects.toThrow();
    expect((await db.pantry_lots.get(a.id))?.grams).toBe(25);
    await deleteMeal(db, (await db.daily_meals.toArray())[0]!.id);
    expect(await db.pantry_lots.get(a.id)).toEqual(a);
    const old = JSON.parse(JSON.stringify(backup));
    old.schemaVersion = 5;
    delete old.tables.pantry_lots;
    delete old.tables.pantry_moves;
    await restoreBackup(db, parseBackup(JSON.stringify(old)));
    expect(await db.pantry_lots.count()).toBe(0);
  } finally { await db.delete(); }
});
