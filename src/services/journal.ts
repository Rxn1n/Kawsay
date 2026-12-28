import { isValidISODate } from '../core/dateUtils';
import { type Db, nowIso } from '../db/db';
import type { MealRow, MealType } from '../db/models';
import { MEAL_TYPES } from '../lib/nutrition';

export const earliest = '1900-01-01';
export function journalDate(value: string, today: string) {
  return value >= earliest && value <= today && isValidISODate(value) ? value : today;
}

export function readJournal(db: Db, date: string) {
  return db.transaction('r', db.daily_meals, db.hydration, async () => {
    const [entries, water] = await Promise.all([
      db.daily_meals.where('eaten_on').equals(date).toArray(),
      db.hydration.where('logged_on').equals(date).toArray(),
    ]);
    const sections = MEAL_TYPES.map(type => ({ type, items: entries.filter(m => m.meal_type === type) }));
    return { date, sections, count: entries.length, water, ml: water.reduce((sum, w) => sum + w.ml, 0) };
  });
}

export const isMenu = (row: MealRow) => !!row.request_id?.startsWith('plate:menu:');

/** La identidad del registro y sus movimientos de despensa se conservan. */
export async function moveEntry(db: Db, original: MealRow, target: MealType) {
  if (!MEAL_TYPES.includes(target)) throw Error('Selecciona una comida válida.');
  return db.transaction('rw', db.daily_meals, async () => {
    const row = await db.daily_meals.get(original.id);
    if (!row || row.eaten_on !== original.eaten_on || row.created_at !== original.created_at ||
        row.request_id !== original.request_id || row.food_name !== original.food_name ||
        row.updated_at !== original.updated_at || row.meal_type !== original.meal_type) {
      throw Error('El registro cambió. Revisa el diario y vuelve a intentarlo.');
    }
    if (isMenu(row)) throw Error('Gestiona esta entrada desde el menú semanal.');
    if (target !== row.meal_type) await db.daily_meals.update(row.id, { meal_type: target, updated_at: nowIso() });
  });
}
