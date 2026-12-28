import seedData from '../data/seed_foods.json';
import type { Db } from './db';
import { seedDishCatalog } from '../services/estimateFoods';
import { newFoodToRow } from './repositories/foodRepo';

interface SeedFood {
  seed_key: string;
  name: string;
  category: string;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
  fiber_100g: number;
  portions: { label: string; grams: number }[];
}

const SEED_FOODS: readonly SeedFood[] = seedData.foods;

/**
 * Inserta los alimentos semilla que falten. Idempotente: usa `seed_key`
 * (índice único), así que ejecutarla en cada arranque no duplica filas y
 * respeta favoritos/contadores existentes. Devuelve cuántos insertó.
 */
export async function seedFoodCatalog(db: Db): Promise<number> {
  const count = await db.food_catalog.where('seed_key').anyOf(SEED_FOODS.map((f) => f.seed_key)).count();
  if (count >= SEED_FOODS.length) return 0;

  return db.transaction('rw', db.food_catalog, async () => {
    let inserted = 0;
    for (const f of SEED_FOODS) {
      if (await db.food_catalog.where('seed_key').equals(f.seed_key).first()) continue;
      await db.food_catalog.add(
        newFoodToRow({
          seedKey: f.seed_key,
          name: f.name,
          category: f.category,
          source: 'seed',
          kcal100g: f.kcal_100g,
          protein100g: f.protein_100g,
          carbs100g: f.carbs_100g,
          fat100g: f.fat_100g,
          fiber100g: f.fiber_100g,
          portions: f.portions,
        }),
      );
      inserted += 1;
    }
    return inserted;
  });
}

/** Abre la base y siembra el catálogo. Se llama una vez al arrancar la app. */
const starting = new WeakMap<Db, Promise<boolean>>();

/** Comparte un arranque pendiente. Un fallo temporal permite volver a intentarlo. */
export function initDatabase(db: Db) {
  const pending = starting.get(db);
  if (pending) return pending;
  const run = (async () => {
    await db.open();
    await seedFoodCatalog(db);
    try { await seedDishCatalog(db); return true; }
    catch { return false; }
  })().finally(() => starting.delete(db));
  starting.set(db, run);
  return run;
}
