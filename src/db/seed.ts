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
export async function initDatabase(db: Db): Promise<void> {
  await db.open();
  await seedFoodCatalog(db);
  // Los platos preparados no deben impedir que la app arranque.
  await seedDishCatalog(db).catch((e: unknown) => console.warn('No se pudieron sembrar los platos', e));
}
