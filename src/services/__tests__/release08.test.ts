import Dexie from 'dexie';
import { createBackup, parseBackup, resetAllData, restoreBackup } from '../../db/backup';
import { KawsayDB, V5 as SCHEMA } from '../../db/db';
import { createInitializedDb } from '../../db/testing/testDb';
import { fillWeek, suggestions, toggleTraining } from '../../features/planner/ideas';
import { datesOf, emptyWeek, monday, readWeek, revise, shopping, slot } from '../../features/planner/week';
import { completeOnboarding } from '../planService';
import { expandServing, loadWeek, logPlanned, saveWeek, undoPlanned } from '../planner';
import { readRecipe, removeRecipe, saveRecipe } from '../recipes';

const start = '2026-12-21';
const today = '2026-12-23';
const snack = slot(today, 'snack');

async function setup() {
  const db = await createInitializedDb();
  const data = await loadWeek(db, start);
  const week = fillWeek(start, data.week, data.foods);
  return { db, data, week };
}

test('semanas de lunes a domingo al cambiar de año y en años bisiestos', () => {
  expect(monday('2027-01-03')).toBe('2026-12-28');
  expect(datesOf('2026-12-28').at(-1)).toBe('2027-01-03');
  expect(datesOf(monday('2028-02-29'))).toContain('2028-02-29');
});

test('resuelve 20 ideas, genera 28 espacios y respeta las comidas elegidas', async () => {
  const { data, week, db } = await setup();
  const all = [suggestions(data.foods, 'breakfast', false), suggestions(data.foods, 'lunch', false),
    suggestions(data.foods, 'snack', false), suggestions(data.foods, 'snack', true)].flat();
  expect(new Set(all.map(a => a.name)).size).toBe(20);
  expect(Object.keys(week.meals)).toHaveLength(28);
  for (const day of datesOf(start)) {
    expect(week.meals[slot(day, 'lunch')]?.name).not.toBe(week.meals[slot(day, 'dinner')]?.name);
  }
  const partial = fillWeek(start, emptyWeek(), data.foods, today);
  expect(Object.keys(partial.meals)).toHaveLength(20);
  partial.meals[snack]!.name = 'Mi colación';
  expect(fillWeek(start, partial, data.foods).meals[snack]?.name).toBe('Mi colación');
  await saveWeek(db, start, week);
  expect(await db.daily_meals.count()).toBe(0);
});

test('el entrenamiento solo cambia el snack automático pendiente', async () => {
  const { data, week } = await setup();
  const active = toggleTraining(week, today, data.foods, false);
  expect(active.meals[snack]).not.toEqual(week.meals[snack]);
  expect(toggleTraining(active, today, data.foods, false)).toEqual(week);
  expect(toggleTraining(week, today, data.foods, true).meals).toEqual(week.meals);
  week.meals[snack]!.automatic = false;
  expect(toggleTraining(week, today, data.foods, false).meals).toEqual(week.meals);
});

test('suma ingredientes repetidos y desmarca solo lo que ya no alcanza', () => {
  const plate = { name: 'Plato', note: '', items: [{ foodId: 1, grams: 80 }, { foodId: 2, grams: 90.3 }] };
  const before = { training: [], checked: [1, 2], meals: { [snack]: plate } };
  const meals = { ...before.meals, [slot(start, 'dinner')]: { ...plate, items: [{ foodId: 1, grams: 60.4 }] } };
  const after = revise(before, meals);
  expect(after.checked).toEqual([2]);
  expect(shopping(after)).toEqual([{ foodId: 1, grams: 140.4 }, { foodId: 2, grams: 90.3 }]);
  expect(revise(after, {}).checked).toEqual([]);
});

test('una receta dentro de otra se expande por porción y se conserva al borrar la original', async () => {
  const { db, data } = await setup();
  const a = data.foods[0]!;
  const b = data.foods[1]!;
  const parent = await saveRecipe(db, 'Mezcla', [{ food: a, grams: 120 }, { food: b, grams: 80 }], 2);
  const recipe = (await loadWeek(db, start)).byId.get(parent)!;
  const id = await saveRecipe(db, 'Plato', [{ food: recipe, grams: 150 }, { food: a, grams: 50 }], 2);
  const items = expandServing((await loadWeek(db, start)).rows, id);
  expect(items).toEqual([{ foodId: a.id, grams: 70 }, { foodId: b.id, grams: 30 }]);
  const week = emptyWeek();
  week.meals[snack] = { name: 'Plato', note: '', items };
  await saveWeek(db, start, week);
  await removeRecipe(db, (await readRecipe(db, id)).row);
  await removeRecipe(db, (await readRecipe(db, parent)).row);
  expect(shopping((await loadWeek(db, start)).week)).toEqual(items);
});

test('bloquea fechas futuras y registra la confirmación una sola vez incluso con doble toque', async () => {
  const { db, week } = await setup();
  await saveWeek(db, start, week);
  const { revision } = await loadWeek(db, start);
  await expect(logPlanned(db, '2026-12-24', 'snack', revision, today)).rejects.toThrow(/futura/);
  expect(await db.daily_meals.count()).toBe(0);
  await Promise.all([1, 2].map(() => logPlanned(db, today, 'snack', revision, today)));
  const logged = await db.daily_meals.toArray();
  expect(logged).toHaveLength(week.meals[snack]!.items.length);
  expect((await loadWeek(db, start)).logged.has(snack)).toBe(true);
  await saveWeek(db, start, emptyWeek(), revision);
  expect(await db.daily_meals.toArray()).toEqual(logged);
});

test('una segunda ventana con una versión antigua no pisa el menú ni registra otra comida', async () => {
  const { db, week } = await setup();
  await saveWeek(db, start, week);
  await expect(saveWeek(db, start, emptyWeek())).rejects.toThrow(/otra ventana/);
  await expect(logPlanned(db, today, 'snack', undefined, today)).rejects.toThrow(/otra ventana/);
  expect(await db.daily_meals.count()).toBe(0);
});

test('las fechas de otra semana, los gramos inválidos y los productos desconocidos se rechazan', async () => {
  const { db, week } = await setup();
  const row = (value: unknown) => ({ id: start, plan_json: JSON.stringify(value) });
  expect(() => readWeek(row({ ...week, training: ['2027-01-09'] }))).toThrow();
  expect(() => readWeek(row({ ...week, meals: { fake: week.meals[snack] } }))).toThrow();
  week.meals[snack]!.items[0]!.grams = -2;
  await expect(saveWeek(db, start, week)).rejects.toThrow();
  week.meals[snack]!.items[0] = { foodId: 9876543, grams: 1 };
  await expect(saveWeek(db, start, week)).rejects.toThrow();
  expect(await db.meal_weeks.count()).toBe(0);
});

test('la copia guarda los días, las compras y el menú, y restaurar v2 crea semanas vacías', async () => {
  const { db, week } = await setup();
  await completeOnboarding(db, { age: 17, sex: 'male', heightCm: 170, weightKg: 65,
    activityLevel: 'moderate', goal: 'maintain', bodyFat: null }, start);
  week.training = [today];
  week.checked = [shopping(week)[0]!.foodId];
  await saveWeek(db, start, week);
  const backup = await createBackup(db);
  await resetAllData(db);
  expect(await db.meal_weeks.count()).toBe(0);
  await restoreBackup(db, parseBackup(JSON.stringify(backup)));
  expect((await loadWeek(db, start)).week).toEqual(week);
  expect((await db.user_profile.get(1))?.target_kcal).toBeNull();
  const bad = structuredClone(backup);
  bad.tables.food_catalog = bad.tables.food_catalog.filter(r => r.id !== week.checked[0]);
  await expect(restoreBackup(db, bad)).rejects.toThrow();
  expect((await loadWeek(db, start)).week).toEqual(week);
  const old = JSON.parse(JSON.stringify(backup));
  delete old.tables.meal_weeks;
  expect(() => parseBackup(JSON.stringify(old))).toThrow();
  old.schemaVersion = 2;
  await restoreBackup(db, parseBackup(JSON.stringify(old)));
  expect((await loadWeek(db, start)).week).toEqual(emptyWeek());
});

test('la migración de la base v2 mantiene agua y diario', async () => {
  const name = 'menu-v2-' + Date.now();
  const legacy = new Dexie(name);
  const { meal_weeks, kage_link, check_ins, ...v2 } = SCHEMA;
  expect(kage_link).toBe("id");
  expect(check_ins).toBe('id');
  expect(meal_weeks).toBe('id');
  legacy.version(2).stores(v2);
  await legacy.table('hydration').add({ ml: 250, logged_on: today });
  await legacy.table('daily_meals').add({ food_name: 'Pan', request_id: 'anterior' });
  legacy.close();
  const upgraded = new KawsayDB(name);
  await upgraded.open();
  expect(await upgraded.meal_weeks.count()).toBe(0);
  expect((await upgraded.hydration.toArray())[0]?.ml).toBe(250);
  expect((await upgraded.daily_meals.toArray())[0]?.food_name).toBe('Pan');
  await upgraded.delete();
});

test('deshacer un registro anterior conserva el menú, otras comidas y los nuevos intentos', async () => {
  const { db, week } = await setup();
  await saveWeek(db, start, week);
  const { revision } = await loadWeek(db, start);
  await logPlanned(db, start, 'lunch', revision, today);
  await logPlanned(db, start, 'snack', revision, today);
  const key = slot(start, 'snack');
  const ids = (await loadWeek(db, start)).entries.get(key)!;
  await undoPlanned(db, start, 'snack', ids);
  const after = await loadWeek(db, start);
  expect(after.logged.has(key)).toBe(false);
  expect(after.logged.has(slot(start, 'lunch'))).toBe(true);
  expect(after.week).toEqual(week);
  await logPlanned(db, start, 'snack', revision, today);
  await expect(undoPlanned(db, start, 'snack', ids)).rejects.toThrow(/cambió/);
  expect((await loadWeek(db, start)).logged.has(key)).toBe(true);
});
