import Dexie from 'dexie';
import { newEntry, sleepMinutes, timeLabel, validateCheckIn } from '../../core/checkIn';
import { addDays } from '../../core/dateUtils';
import { createBackup, parseBackup, resetAllData, restoreBackup } from '../../db/backup';
import { KawsayDB, V5 as SCHEMA } from '../../db/db';
import { addMeal } from '../../db/repositories';
import { createInitializedDb, createTestDb } from '../../db/testing/testDb';
import { emptyWeek, monday } from '../../features/planner/week';
import { comparison, highlights, reportText } from '../../features/progress/report';
import { saveWeek } from '../planner';
import { completeOnboarding } from '../planService';
import { loadProgress, writeCheckIn } from '../progress';
import { logWater } from '../water';

const today = '2026-12-27';
const draft = { ...newEntry(today), energy: 4, notes: 'Nota privada' };
const prior = addDays(today, -1);

test('separa un dato ausente, cero horas y tiempos con minutos', () => {
  expect(sleepMinutes('', '')).toBeNull();
  expect(sleepMinutes('0', '')).toBe(0);
  expect(sleepMinutes('08', '05')).toBe(485);
  expect(sleepMinutes('', '15')).toBe(15);
  expect(timeLabel(485)).toBe('8 h 5 min');
  expect(timeLabel(59.8)).toBe('1 h');
  expect(() => sleepMinutes('8', '60')).toThrow();
  expect(() => sleepMinutes('-1', '10')).toThrow();
  expect(() => sleepMinutes('24', '01')).toThrow();
});

test('rechaza entradas vacías, futuras o con niveles y duraciones incompatibles', async () => {
  const db = createTestDb();
  for (const row of [
    newEntry(today), { ...draft, id: '2026-12-28' }, { ...draft, id: '2026-02-30' },
    { ...draft, energy: 0 }, { ...draft, recovery: 5.5 }, { ...draft, sleep_min: 1441 },
    { ...draft, duration_min: 20 }, { ...draft, notes: 'x'.repeat(401) },
    { ...draft, activity: 'rest' as const, duration_min: 5 },
  ]) await expect(writeCheckIn(db, row, false, today)).rejects.toThrow();
  expect(() => validateCheckIn({ ...draft, revision: 1, activity: 'constructor' })).toThrow();
  expect(await db.check_ins.count()).toBe(0);
});

test('edita una sola entrada por día y protege de escrituras y borrados desactualizados', async () => {
  const db = createTestDb();
  await writeCheckIn(db, draft, false, today);
  const original = (await db.check_ins.get(today))!;
  await writeCheckIn(db, { ...original, recovery: 3 }, false, today);
  await expect(writeCheckIn(db, original, false, today)).rejects.toThrow(/ventana/);
  await expect(writeCheckIn(db, original, true, today)).rejects.toThrow(/ventana/);
  expect(await db.check_ins.count()).toBe(1);
  const edited = (await db.check_ins.get(today))!;
  expect(edited.recovery).toBe(3);
  await logWater(db, today, 200);
  await writeCheckIn(db, edited, true, today);
  expect(await db.check_ins.count()).toBe(0);
  expect(await db.hydration.count()).toBe(1);
});

test('calcula cada media con su propio número de días, sin rellenar ausencias', async () => {
  const db = createTestDb();
  const empty = await loadProgress(db, today, 7);
  expect(empty.current.stats.water).toEqual({ value: null, count: 0 });
  expect(comparison(empty, 'sleep')).toBeNull();
  await writeCheckIn(db, { ...draft, sleep_min: 0 }, false, today);
  await writeCheckIn(db, { ...newEntry(prior), sleep_min: 480, recovery: 3 }, false, today);
  await logWater(db, today, 300);
  await logWater(db, today, 200);
  await logWater(db, prior, 350);
  const { current } = await loadProgress(db, today, 7);
  expect(current.stats.sleep).toEqual({ value: 240, count: 2 });
  expect(current.stats.recovery).toEqual({ value: 3, count: 1 });
  expect(current.stats.energy).toEqual({ value: 4, count: 1 });
  expect(current.stats.water).toEqual({ value: 425, count: 2 });
});

test.each([7, 30] as const)('dos ventanas de %i días sin solapamientos al cruzar un año bisiesto', async length => {
  const db = createTestDb();
  const end = '2024-03-01';
  for (const offset of [1, 0, 1 - length, -length, 1 - 2 * length, -2 * length]) {
    await logWater(db, addDays(end, offset), offset >= 1 - length ? 200 : 300);
  }
  const data = await loadProgress(db, end, length);
  expect(data.current.days[length - 2]?.date).toBe('2024-02-29');
  expect(data.current.days).toHaveLength(length);
  expect(data.previous.days).toHaveLength(length);
  expect(data.current.stats.water).toEqual({ value: 200, count: 2 });
  expect(data.previous.stats.water).toEqual({ value: 300, count: 2 });
  expect(comparison(data, 'water')).toBe('−100 ml');
});

test('cuenta cada comida una vez aunque tenga varios ingredientes', async () => {
  const db = createTestDb();
  for (const mealType of ['lunch', 'lunch', 'lunch', 'snack'] as const) {
    await addMeal(db, { date: today, mealType, foodId: null, foodName: 'Comida de prueba', grams: 90,
      kcal: 100, proteinG: 1, carbsG: 5, fatG: 1, entryMethod: 'manual' });
  }
  const { current } = await loadProgress(db, today, 7);
  expect(current.stats.meals).toEqual({ value: 2, count: 1 });
  expect(current.mealDays.map(m => m.count)).toEqual([0, 1, 1, 0]);
});

test('los planes no cuentan como entrenamientos y el descanso debe ser explícito', async () => {
  const db = createTestDb();
  await saveWeek(db, monday(today), { ...emptyWeek(), training: [today, prior] });
  await writeCheckIn(db, { ...draft, activity: 'boxing', duration_min: 45 }, false, today);
  await writeCheckIn(db, { ...draft, id: prior, activity: 'rest' }, false, today);
  await writeCheckIn(db, { ...draft, id: addDays(today, -2), activity: 'rope' }, false, today);
  const { current } = await loadProgress(db, today, 7);
  expect(current).toMatchObject({ planned: 2, plannedAndTrained: 1, training: 2, rest: 1, timed: 1, minutes: 45 });
  expect(highlights(current).join(' ')).not.toContain('Energía media');
});

test('el informe usa valoraciones personales sin exponer notas ni metas de peso', async () => {
  const db = createTestDb();
  for (let i = 0; i < 4; i++) {
    await writeCheckIn(db, { ...draft, id: addDays(today, -i), activity: i % 2 ? 'rest' : 'boxing' }, false, today);
  }
  const text = reportText(await loadProgress(db, today, 30));
  expect(text).toContain('Energía media');
  expect(text).toContain('Boxeo · 2 días');
  expect(text).not.toMatch(/Nota privada|kcal|NaN|Infinity|undefined|peso/i);
});

test('la migración de v3 conserva semanas y registros de agua', async () => {
  const name = 'progress-v3-' + Date.now();
  const legacy = new Dexie(name);
  const { kage_link, check_ins, ...v3 } = SCHEMA;
  expect(kage_link).toBe("id");
  expect(check_ins).toBe('id');
  legacy.version(3).stores(v3);
  await legacy.table('meal_weeks').add({ id: monday(today), plan_json: JSON.stringify(emptyWeek()) });
  await legacy.table('hydration').add({ ml: 300, logged_on: today });
  legacy.close();
  const db = new KawsayDB(name);
  await db.open();
  expect(await db.meal_weeks.count()).toBe(1);
  expect(await db.check_ins.count()).toBe(0);
  expect((await loadProgress(db, today, 7)).current.stats.water.value).toBe(300);
  await db.delete();
});

test('respaldo completo, rechazo de datos alterados y restauración de v3 sin registros diarios', async () => {
  const db = await createInitializedDb();
  await completeOnboarding(db, { age: 17, sex: 'male', heightCm: 170, weightKg: 65,
    activityLevel: 'moderate', goal: 'maintain', bodyFat: null }, '2026-11-01');
  await writeCheckIn(db, draft, false, today);
  const backup = await createBackup(db);
  expect(backup.schemaVersion).toBe(6);
  await resetAllData(db);
  expect(await db.check_ins.count()).toBe(0);
  await restoreBackup(db, parseBackup(JSON.stringify(backup)));
  expect((await db.check_ins.get(today))?.notes).toBe(draft.notes);
  expect((await db.user_profile.get(1))?.target_kcal).toBeNull();
  const damaged = structuredClone(backup);
  damaged.tables.check_ins[0]!.energy = 10;
  await expect(restoreBackup(db, damaged)).rejects.toThrow();
  expect((await db.check_ins.get(today))?.energy).toBe(4);
  const old = JSON.parse(JSON.stringify(backup));
  delete old.tables.check_ins;
  expect(() => parseBackup(JSON.stringify(old))).toThrow();
  old.schemaVersion = 3;
  await restoreBackup(db, parseBackup(JSON.stringify(old)));
  expect(await db.check_ins.count()).toBe(0);
});
