import { afterEach, expect, it } from 'vitest';
import { createTestDb } from '../../db/testing/testDb';
import { initDatabase } from '../../db/seed';
import { addMeal, deleteMeal, getDailyTotals } from '../../db/repositories';
import { recordWithStock, saveLot } from '../pantry';
import { logWater } from '../water';
import { journalDate, moveEntry, readJournal } from '../journal';
import { parseHash, to } from '../../router';

const db = createTestDb();
const date = '2026-12-27';
const sample = { date, mealType: 'breakfast', foodId: null, foodName: 'Prueba', grams: 100,
  entryMethod: 'search', kcal: 100, proteinG: 4, carbsG: 12, fatG: 4 } as const;
afterEach(async () => { await db.delete(); });

it('valida el calendario y evita fechas futuras', () => {
  for (const value of ['', '2026-12-28', '1899-12-31', '2026-02-29', 'ayer']) {
    expect(journalDate(value, date)).toBe(date);
  }
  expect(journalDate('2024-02-29', date)).toBe('2024-02-29');
});
it('conserva los signos de pregunta en los parámetros de búsqueda', () => {
  expect(parseHash('#/food/search?q=arroz?').query.get('q')).toBe('arroz?');
  expect(parseHash(to('/food/search', { q: 'té & limón?' })).query.get('q')).toBe('té & limón?');
});
it('separa los días de comida y agua, incluso sin registros', async () => {
  await db.open();
  await logWater(db, date, 250);
  await logWater(db, date, 200);
  await logWater(db, '2026-12-26', 300);
  await addMeal(db, sample);
  await addMeal(db, { ...sample, date: '2026-12-26' });
  expect(await readJournal(db, date)).toMatchObject({ ml: 450, count: 1 });
  expect(await readJournal(db, '2026-12-25')).toMatchObject({ ml: 0, count: 0 });
});
it('cambiar de comida mantiene los totales, el descuento y la devolución del lote', async () => {
  await initDatabase(db);
  const foodId = (await db.food_catalog.toCollection().first())!.id;
  const lot = await saveLot(db, foodId, 250, null);
  await recordWithStock(db, [{ foodId, grams: 100 }], 'manual', false,
    () => addMeal(db, { ...sample, foodId }, 'manual'), () => true, date);
  const original = (await db.daily_meals.toArray())[0]!;
  const totals = await getDailyTotals(db, date);
  await moveEntry(db, original, 'lunch');
  expect(await getDailyTotals(db, date)).toEqual(totals);
  expect((await readJournal(db, date)).sections.find(s => s.type === 'lunch')?.items[0]?.id).toBe(original.id);
  expect((await db.pantry_lots.get(lot.id))?.grams).toBe(150);
  expect(await db.pantry_moves.count()).toBe(1);
  await deleteMeal(db, original.id);
  expect((await db.pantry_lots.get(lot.id))?.grams).toBe(250);
});
it('impide que dos ventanas sobrescriban el mismo registro', async () => {
  await db.open();
  await addMeal(db, sample);
  const entry = (await db.daily_meals.toArray())[0]!;
  const results = await Promise.allSettled([moveEntry(db, entry, 'lunch'), moveEntry(db, entry, 'snack')]);
  expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
  await deleteMeal(db, entry.id);
  await expect(moveEntry(db, entry, 'dinner')).rejects.toThrow(/cambió/);
});
it('conserva el vínculo de las entradas programadas con el menú', async () => {
  await db.open();
  await addMeal(db, sample, 'plate:menu:2026-12-27:breakfast:0');
  const entry = (await db.daily_meals.toArray())[0]!;
  await expect(moveEntry(db, entry, 'lunch')).rejects.toThrow(/menú semanal/);
  expect(await db.daily_meals.get(entry.id)).toEqual(entry);
});
