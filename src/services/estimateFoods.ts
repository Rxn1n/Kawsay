import { DISH_CATEGORIES, type DishCategoryKey } from '../data/dishCategories';
import { DISHES } from '../data/dishes';
import type { Db } from '../db/db';
import { mapFood, type Food } from '../db/models';
import { newFoodToRow, normalizeSearchText } from '../db/repositories/foodRepo';
import { validateFoodRow } from '../db/validation';
import { dishEstimate, typicalPortion, type FoodEstimate } from '../features/food/estimate';

function estimateToRow(est: FoodEstimate) {
  const row = newFoodToRow({
    seedKey: est.seedKey,
    name: est.name,
    category: est.category.key,
    source: est.kind === 'dish' ? 'seed' : 'user',
    kcal100g: est.kcal100g,
    protein100g: est.protein100g,
    carbs100g: est.carbs100g,
    fat100g: est.fat100g,
    fiber100g: est.fiber100g,
    defaultServingG: typicalPortion(est.portions).grams,
    portions: est.portions,
    mlLabel: est.modelLabel,
  });
  row.search_name = normalizeSearchText(`${est.name} ${est.searchExtra} ${est.modelLabel ?? ''}`);
  return row;
}

/**
 * Devuelve el id del alimento del catálogo que corresponde a una estimación
 * (plato conocido, tipo de plato o etiqueta del modelo), creándolo si falta.
 */
export async function ensureEstimateFood(db: Db, est: FoodEstimate): Promise<number> {
  const existing = await db.food_catalog.where('seed_key').equals(est.seedKey).first();
  if (existing) return existing.id;
  const row = estimateToRow(est);
  validateFoodRow(row);
  try {
    return (await db.food_catalog.add(row)) as number;
  } catch (e) {
    // Dos toques seguidos pueden intentar crearlo a la vez (índice único).
    const again = await db.food_catalog.where('seed_key').equals(est.seedKey).first();
    if (again) return again.id;
    throw e;
  }
}

/**
 * Siembra los platos preparados en el catálogo para que aparezcan en la
 * búsqueda. Idempotente; si cambian los valores de un plato en una versión
 * nueva de la app, los actualiza sin tocar favoritos ni contadores.
 */
export async function seedDishCatalog(db: Db): Promise<number> {
  let changed = 0;
  await db.transaction('rw', db.food_catalog, async () => {
    // Leer bajo el mismo bloqueo que las escrituras evita inserciones dobles al abrir dos pestañas.
    const existing = await db.food_catalog.where('seed_key').startsWith('dish:').toArray();
    const byKey = new Map(existing.map((r) => [r.seed_key, r]));
    for (const d of DISHES) {
      const row = estimateToRow(dishEstimate(d));
      const current = byKey.get(row.seed_key);
      if (!current) {
        await db.food_catalog.add(row);
        changed += 1;
      } else if (
        current.name !== row.name ||
        current.kcal_100g !== row.kcal_100g ||
        current.protein_100g !== row.protein_100g ||
        current.carbs_100g !== row.carbs_100g ||
        current.fat_100g !== row.fat_100g ||
        current.fiber_100g !== row.fiber_100g ||
        current.category !== row.category ||
        current.portions_json !== row.portions_json ||
        current.search_name !== row.search_name
      ) {
        await db.food_catalog.update(current.id, {
          name: row.name,
          search_name: row.search_name,
          category: row.category,
          kcal_100g: row.kcal_100g,
          protein_100g: row.protein_100g,
          carbs_100g: row.carbs_100g,
          fat_100g: row.fat_100g,
          fiber_100g: row.fiber_100g,
          default_serving_g: row.default_serving_g,
          portions_json: row.portions_json,
          updated_at: row.updated_at,
        });
        changed += 1;
      }
    }
  });
  return changed;
}

/** Alimentos del catálogo de un tipo de plato (para explorar sin escribir). */
export async function listFoodsByCategory(db: Db, key: DishCategoryKey, limit = 60): Promise<Food[]> {
  const rows = await db.food_catalog.where('seed_key').startsWith('dish:').toArray();
  return rows
    .filter((r) => r.category === key)
    .sort((a, b) => b.use_count - a.use_count || a.name.localeCompare(b.name, 'es'))
    .slice(0, limit)
    .map(mapFood);
}

/** ¿Es un valor estimado (plato preparado o tipo de plato) y no una etiqueta exacta? */
export function isEstimatedFood(food: Pick<Food, 'seedKey' | 'category'>): boolean {
  return !!food.seedKey && /^(dish|cat|est):/.test(food.seedKey);
}

export function categoryOf(food: Pick<Food, 'category'>) {
  return food.category && food.category in DISH_CATEGORIES ? DISH_CATEGORIES[food.category as DishCategoryKey] : null;
}
