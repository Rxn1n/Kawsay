import { allocate, validateLot, type Lot } from '../core/pantry';
import { todayLocalISODate } from '../core/dateUtils';
import type { Db } from '../db/db';
import { mapFood, type FoodRow, type MealType } from '../db/models';
import { suggestions } from '../features/planner/ideas';
import type { Part, PlannedMeal } from '../features/planner/week';
import { expandServing } from './planner';
import { combos, ingredients } from '../data/combos';

const conflict = 'La despensa cambió en otra ventana. Revisa las cantidades e inténtalo de nuevo.';

export async function saveLot(db: Db, foodId: number, grams: number, expires: string | null, original?: Lot) {
  const lot = { id: original?.id ?? crypto.randomUUID(), food_id: foodId, grams, expires };
  validateLot(lot);
  await db.transaction('rw', [db.pantry_lots, db.food_catalog], async () => {
    const food = await db.food_catalog.get(foodId);
    if (!food || food.recipe_json) throw new Error('Elige un ingrediente del catálogo.');
    if (original) await checkLot(db, original);
    await db.pantry_lots.put(lot);
  });
  return lot;
}

async function checkLot(db: Db, original: Lot) {
  const current = await db.pantry_lots.get(original.id);
  if (!current || current.food_id !== original.food_id || current.grams !== original.grams ||
      current.expires !== original.expires) throw new Error(conflict);
}

export async function removeLot(db: Db, original: Lot) {
  await db.transaction('rw', db.pantry_lots, async () => {
    await checkLot(db, original);
    await db.pantry_lots.delete(original.id);
  });
}

async function preview(db: Db, parts: Part[], date: string) {
  const lots = await db.pantry_lots.toArray();
  if (!lots.length) return { used: [], message: '' };
  const rows = new Map((await db.food_catalog.toArray()).map(r => [r.id, r]));
  const demand = parts.flatMap((p, index) => expandServing(rows, p.foodId, p.grams)
    .map(item => ({ ...item, index, date })));
  const { used, missing } = allocate(lots, demand);
  const totals = new Map<number, number>();
  for (const { lot, grams } of used) totals.set(lot.food_id, (totals.get(lot.food_id) ?? 0) + Math.round(grams * 10));
  const summary = Array.from(totals, ([id, amount]) => '• ' + rows.get(id)!.name + ' · ' + amount / 10 + ' g');
  const message = ['¿Descontar de la despensa?', ...summary,
    missing.length ? 'Solo se descontará lo disponible.' : '',
    'Aceptar registra y descuenta. Cancelar registra solo en el diario.'].filter(Boolean).join('\n');
  return { used, message };
}

/** El diálogo queda fuera de IndexedDB. Después se verifica el mismo reparto bajo bloqueo. */
export async function recordWithStock(db: Db, parts: Part[], request: string, plate: boolean,
  record: () => Promise<unknown>, confirm: (text: string) => boolean, today = todayLocalISODate()) {
  const prefix = 'plate:' + request + ':';
  const exists = () => plate ? db.daily_meals.where('request_id').startsWith(prefix).count()
    : db.daily_meals.where('request_id').equals(request).count();
  if (await exists()) return;
  const plan = await db.transaction('r', [db.pantry_lots, db.food_catalog], () => preview(db, parts, today));
  if (!plan.used.length || !confirm(plan.message)) {
    await record();
    return;
  }
  await db.transaction('rw', [db.pantry_lots, db.pantry_moves, db.daily_meals, db.food_catalog, db.meal_weeks], async () => {
    if (await exists()) return;
    const updated = await preview(db, parts, today);
    if (JSON.stringify(updated) !== JSON.stringify(plan)) throw new Error(conflict);
    await record();
    for (const { lot, index, grams } of updated.used) {
      const key = plate ? prefix + index : request;
      const meal = await db.daily_meals.where('request_id').equals(key).first();
      if (!meal || meal.food_id !== parts[index]?.foodId || meal.grams !== parts[index]?.grams) throw new Error(conflict);
      const left = Math.round((lot.grams - grams) * 10) / 10;
      if (left) await db.pantry_lots.update(lot.id, { grams: left });
      else await db.pantry_lots.delete(lot.id);
      await db.pantry_moves.add({ ...lot, grams, id: meal.id + '_' + lot.id, meal_id: meal.id, lot_id: lot.id });
    }
  });
}

export function catalogIdeas(catalog: FoodRow[], type?: MealType, training = false) {
  const rows = new Map(catalog.map(row => [row.id, row]));
  const byKey = new Map(catalog.map(row => [row.seed_key, row.id]));
  const foods = catalog.map(mapFood);
  const meals: PlannedMeal[] = [];
  for (const r of catalog) {
    if (!r.recipe_json) continue;
    try {
      const items = expandServing(rows, r.id);
      if (items.length <= 60) meals.push({ name: r.name.slice(0, 120), note: 'Una porción de tu receta.', items });
    } catch { /* Una receta incompleta no impide consultar el resto. */ }
  }
  for (const [, name, category, parts] of combos) {
    if (type && (type === 'breakfast' || type === 'snack') !== (category === 'desayuno' || category === 'sanduche')) continue;
    const items = parts.map(k => ({ foodId: byKey.get(ingredients[k][1]) ?? 0, grams: ingredients[k][2] }));
    if (items.every(i => i.foodId)) meals.push({ name, items, note: '' });
  }
  if (type) meals.push(...suggestions(foods, type, training));
  else for (const kind of ['breakfast', 'lunch', 'snack'] as const) meals.push(...suggestions(foods, kind, false));
  return meals;
}

export async function pantryIdeas(db: Db, lots: Lot[], day: string) {
  const meals = catalogIdeas(await db.food_catalog.toArray());
  return meals.map(meal => {
    const { used, missing } = allocate(lots, meal.items.map((p, index) => ({ ...p, date: day, index })));
    const soonest = used.map(u => u.lot.expires ?? '9999').sort()[0] ?? '9999';
    return { meal, soonest, missing, used: used.length };
  }).filter(m => m.used).sort((a, b) => a.missing.length - b.missing.length || a.soonest.localeCompare(b.soonest));
}
