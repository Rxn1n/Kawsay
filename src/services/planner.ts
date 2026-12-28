import { addDays, isValidISODate, todayLocalISODate } from '../core/dateUtils';
import { restoreStock } from '../db/pantryUndo';
import type { Db } from '../db/db';
import { mapFood, type FoodRow, type MealType } from '../db/models';
import { emptyWeek, monday, readWeek, slot, type Part, type Week } from '../features/planner/week';
import { logPlate, recipeDetails } from './recipes';

export const token = (date: string, type: MealType) => 'menu:' + slot(date, type);
const conflict = 'La semana cambió en otra ventana. Abre de nuevo el menú antes de guardar.';

export async function loadWeek(db: Db, start: string) {
  return db.transaction('r', [db.meal_weeks, db.food_catalog, db.daily_meals], async () => {
    const row = await db.meal_weeks.get(start);
    const catalog = await db.food_catalog.toArray();
    const logs = await db.daily_meals.where('eaten_on').between(start, addDays(start, 7), true, false).toArray();
    const entries = new Map<string, number[]>();
    for (const r of logs) {
      if (!r.request_id?.startsWith('plate:' + token(r.eaten_on, r.meal_type) + ':')) continue;
      const key = slot(r.eaten_on, r.meal_type);
      entries.set(key, [...(entries.get(key) ?? []), r.id]);
    }
    const logged = new Set(entries.keys());
    const recorded = new Set(logs.map(r => slot(r.eaten_on, r.meal_type)));
    const foods = catalog.map(mapFood);
    return {
      start, entries, recorded, revision: row?.plan_json, week: row ? readWeek(row) : emptyWeek(), logged, foods,
      byId: new Map(foods.map(f => [f.id, f])),
      rows: new Map(catalog.map(f => [f.id, f])),
    };
  });
}
export type MenuData = Awaited<ReturnType<typeof loadWeek>>;

export async function saveWeek(db: Db, start: string, week: Week, revision?: string) {
  await db.transaction('rw', [db.meal_weeks, db.food_catalog], async () => {
    const current = await db.meal_weeks.get(start);
    if (current?.plan_json !== revision) throw new Error(conflict);
    const row = { id: start, plan_json: JSON.stringify(week) };
    const normalized = readWeek(row);
    const ids = [...new Set(Object.values(normalized.meals).flatMap(m => m.items.map(i => i.foodId)))];
    const foods = await db.food_catalog.bulkGet(ids);
    if (foods.some(f => !f || f.recipe_json != null)) throw new Error('Un ingrediente cambió. Vuelve a abrir la semana.');
    await db.meal_weeks.put({ id: start, plan_json: JSON.stringify(normalized) });
  });
}

// Congelar una porción en ingredientes simples. Editar o borrar la receta después
// no modifica el menú. Una receta anidada aporta solo la fracción usada.
export function expandServing(rows: Map<number, FoodRow>, foodId: number, weight: number | null = null): Part[] {
  const parts = new Map<number, number>();
  let nodes = 0;
  const expand = (id: number, grams: number | null, depth: number) => {
    const row = rows.get(id);
    if (!row || depth > 30 || ++nodes > 4000) throw new Error('Revisa las referencias de la receta.');
    if (!row.recipe_json) {
      parts.set(id, (parts.get(id) ?? 0) + (grams ?? row.default_serving_g));
      return;
    }
    const recipe = recipeDetails(row.recipe_json);
    const factor = grams == null ? 1 / recipe.servings : grams / recipe.items.reduce((sum, i) => sum + i.grams, 0);
    for (const i of recipe.items) expand(i.foodId, factor * i.grams, depth + 1);
  };
  expand(foodId, weight, 0);
  return Array.from(parts, ([foodId, amount]) => {
    const grams = Math.round(amount * 10) / 10;
    if (weight !== null && grams === 0) return { foodId, grams };
    if (!(grams >= 0.1 && grams <= 5000)) throw new Error('Revisa la cantidad por porción de la receta.');
    return { foodId, grams };
  });
}

/** Solo registrar una comida confirmada. El identificador estable evita dobles pulsaciones. */
export async function logPlanned(db: Db, date: string, type: MealType, revision: string | undefined, today = todayLocalISODate()) {
  if (!isValidISODate(date) || date > today) throw new Error('No puedes registrar una comida futura.');
  await db.transaction('rw', [db.meal_weeks, db.daily_meals, db.food_catalog], async () => {
    const row = await db.meal_weeks.get(monday(date));
    if (!row || row.plan_json !== revision) throw new Error(conflict);
    const planned = readWeek(row).meals[slot(date, type)];
    if (!planned) throw new Error('Ya no hay un plato planificado.');
    const foods = await db.food_catalog.bulkGet(planned.items.map(i => i.foodId));
    const items = planned.items.map((item, i) => {
      const food = foods[i];
      if (!food || food.recipe_json) throw new Error('Falta un ingrediente del menú.');
      return { food: mapFood(food), grams: item.grams };
    });
    await logPlate(db, items, date, type, token(date, type));
  });
}

/** Quitar solo las filas confirmadas desde esta casilla y aún visibles al pulsar. */
export async function undoPlanned(db: Db, date: string, type: MealType, expected: number[]) {
  if (!isValidISODate(date) || !expected.length) throw new Error('Registro inválido.');
  await db.transaction('rw', [db.daily_meals, db.pantry_lots, db.pantry_moves], async () => {
    const rows = await db.daily_meals.where('request_id').startsWith('plate:' + token(date, type) + ':').toArray();
    if (rows.length !== expected.length || rows.some(r => r.eaten_on !== date || r.meal_type !== type || !expected.includes(r.id))) {
      throw new Error('El registro cambió en otra ventana. Revisa el diario.');
    }
    await restoreStock(db, expected);
    await db.daily_meals.bulkDelete(rows.map(r => r.id));
  });
}
