import { addDays, isValidISODate, parseISODate } from '../../core/dateUtils';
import type { MealType } from '../../db/models';
import { MEAL_TYPES } from '../../lib/nutrition';

export interface WeekRow { id: string; plan_json: string }
export interface Part { foodId: number; grams: number }
export interface PlannedMeal {
  name: string;
  note: string;
  items: Part[];
  automatic?: boolean;
}
export interface Week {
  training: string[];
  meals: Record<string, PlannedMeal>;
  checked: number[];
}

export const emptyWeek = (): Week => ({ training: [], meals: {}, checked: [] });
export const slot = (date: string, type: MealType) => date + ':' + type;
export const datesOf = (start: string) => Array.from({ length: 7 }, (_, i) => addDays(start, i));
export function monday(date: string) {
  return addDays(date, -((new Date(parseISODate(date)).getUTCDay() + 6) % 7));
}

export function shopping(week: Week) {
  const grams = new Map<number, number>();
  for (const meal of Object.values(week.meals)) {
    for (const part of meal.items) grams.set(part.foodId, (grams.get(part.foodId) ?? 0) + part.grams);
  }
  return Array.from(grams, ([foodId, g]) => ({ foodId, grams: Math.round(g * 10) / 10 }));
}

// Conservar las marcas solo si el ingrediente sigue en la lista y alcanza la cantidad.
export function revise(week: Week, meals: Week['meals']): Week {
  const prior = new Map(shopping(week).map(i => [i.foodId, i.grams]));
  const checked = shopping({ ...week, meals })
    .filter(i => week.checked.includes(i.foodId) && (prior.get(i.foodId) ?? 0) >= i.grams)
    .map(i => i.foodId);
  return { ...week, meals, checked };
}

const object = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
function invalid(): never { throw new Error('Revisa la semana, los ingredientes y las cantidades del menú.'); }

/** Validar también al reabrir y antes de importar una copia de otro dispositivo. */
export function readWeek(row: { id?: unknown; plan_json?: unknown }, catalog?: ReadonlySet<number>): Week {
  const { id, plan_json } = row;
  if (typeof id !== 'string' || !isValidISODate(id) || monday(id) !== id ||
      typeof plan_json !== 'string' || plan_json.length > 300000) invalid();
  const value: unknown = JSON.parse(plan_json);
  if (!object(value) || !object(value.meals) || !Array.isArray(value.training) || !Array.isArray(value.checked)) invalid();
  const dates = datesOf(id);
  const keys = new Set(dates.flatMap(d => MEAL_TYPES.map(t => slot(d, t))));
  if (new Set(value.training).size !== value.training.length || value.training.some(d => !dates.includes(d))) invalid();
  const week = emptyWeek();
  week.training = value.training;
  for (const [key, meal] of Object.entries(value.meals)) {
    if (!keys.has(key) || !object(meal) || typeof meal.name !== 'string' || !meal.name.trim() || meal.name.length > 120 ||
        typeof meal.note !== 'string' || meal.note.length > 400 || !Array.isArray(meal.items) || !meal.items.length || meal.items.length > 60) invalid();
    const items = meal.items.map((item: unknown) => {
      if (!object(item) || typeof item.foodId !== 'number' || !Number.isSafeInteger(item.foodId) || item.foodId < 1 ||
          (catalog && !catalog.has(item.foodId)) || typeof item.grams !== 'number' ||
          !(item.grams >= 0.1 && item.grams <= 5000)) invalid();
      return { foodId: item.foodId, grams: item.grams };
    });
    week.meals[key] = { name: meal.name, note: meal.note, items, automatic: meal.automatic === true };
  }
  const valid = new Set(shopping(week).map(i => i.foodId));
  if (new Set(value.checked).size !== value.checked.length || value.checked.some(n => !valid.has(n))) invalid();
  week.checked = value.checked;
  return week;
}
