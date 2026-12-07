import { nowIso, type Db } from '../db';
import { mapFood, type Food, type FoodRow, type FoodSource, type Portion } from '../models';
import { validateFoodRow } from '../validation';

/** Normaliza texto para `search_name`: minúsculas, sin tildes ni signos. */
export function normalizeSearchText(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

const isDish = (r: FoodRow) => r.seed_key?.startsWith('dish:') ?? false;

const byName = (a: FoodRow, b: FoodRow) => a.name.localeCompare(b.name, 'es', { sensitivity: 'base' });

/**
 * Búsqueda instantánea en el catálogo local. Cada palabra debe aparecer en el
 * nombre (sin tildes ni mayúsculas). Prioriza coincidencias al inicio,
 * favoritos y alimentos usados con frecuencia. El catálogo cabe en memoria
 * (miles de filas), así que se filtra en JS: más rápido que varios índices.
 */
export async function searchFoods(db: Db, query: string, limit = 50): Promise<Food[]> {
  const normalized = normalizeSearchText(query);
  const terms = normalized.split(' ').filter(Boolean).slice(0, 6);
  const all = await db.food_catalog.toArray();

  if (terms.length === 0) {
    return all
      .sort(
        (a, b) =>
          b.is_favorite - a.is_favorite ||
          b.use_count - a.use_count ||
          (b.last_used_at ?? '').localeCompare(a.last_used_at ?? '') ||
          byName(a, b),
      )
      .slice(0, limit)
      .map(mapFood);
  }

  return all
    .filter((f) => terms.every((t) => f.search_name.includes(t)))
    .sort(
      (a, b) =>
        Number(b.search_name.startsWith(normalized)) - Number(a.search_name.startsWith(normalized)) ||
        b.is_favorite - a.is_favorite ||
        // Alimentos básicos antes que platos preparados con nombre parecido.
        Number(!isDish(b)) - Number(!isDish(a)) ||
        b.use_count - a.use_count ||
        byName(a, b),
    )
    .slice(0, limit)
    .map(mapFood);
}

/** Favoritos y alimentos usados recientemente (para la pantalla de búsqueda). */
export async function listFrequentFoods(db: Db, limit = 8): Promise<Food[]> {
  const all = await db.food_catalog.toArray();
  return all
    .filter((f) => f.is_favorite || f.use_count > 0)
    .sort(
      (a, b) =>
        b.is_favorite - a.is_favorite ||
        (b.last_used_at ?? '').localeCompare(a.last_used_at ?? '') ||
        b.use_count - a.use_count,
    )
    .slice(0, limit)
    .map(mapFood);
}

/** Alimentos básicos del catálogo semilla (sin platos preparados). */
export async function listBasicFoods(db: Db): Promise<Food[]> {
  const rows = await db.food_catalog.where('source').equals('seed').toArray();
  return rows.filter((r) => !isDish(r)).sort(byName).map(mapFood);
}

export async function getFoodById(db: Db, id: number): Promise<Food | null> {
  if (!Number.isInteger(id)) return null;
  const row = await db.food_catalog.get(id);
  return row ? mapFood(row) : null;
}

export async function getFoodByBarcode(db: Db, barcode: string): Promise<Food | null> {
  const row = await db.food_catalog.where('barcode').equals(barcode).first();
  return row ? mapFood(row) : null;
}

export async function setFavorite(db: Db, id: number, favorite: boolean): Promise<void> {
  await db.food_catalog.update(id, { is_favorite: favorite ? 1 : 0, updated_at: nowIso() });
}

export async function markFoodUsed(db: Db, id: number, at: Date = new Date()): Promise<void> {
  const row = await db.food_catalog.get(id);
  if (!row) return;
  await db.food_catalog.update(id, { use_count: row.use_count + 1, last_used_at: at.toISOString() });
}

export interface NewFood {
  name: string;
  source: FoodSource;
  kcal100g: number;
  protein100g: number;
  carbs100g: number;
  fat100g: number;
  fiber100g?: number | null;
  brand?: string | null;
  category?: string | null;
  barcode?: string | null;
  seedKey?: string | null;
  defaultServingG?: number;
  portions?: Portion[];
  mlLabel?: string | null;
}

export function validateNewFood(f: NewFood): string | null {
  if (!f.name.trim()) return 'El nombre es obligatorio.';
  const macros = [f.protein100g, f.carbs100g, f.fat100g];
  if (![f.kcal100g, ...macros].every((n) => Number.isFinite(n) && n >= 0)) {
    return 'Los valores nutricionales deben ser números positivos.';
  }
  if (f.kcal100g > 900) return 'Las calorías por 100 g no pueden superar 900.';
  if (macros.some((n) => n > 100) || macros.reduce((a, b) => a + b, 0) > 100.5) {
    return 'La suma de macros por 100 g no puede superar 100 g.';
  }
  return null;
}

export function newFoodToRow(f: NewFood): Omit<FoodRow, 'id'> {
  const portions = f.portions ?? [];
  const now = nowIso();
  return {
    seed_key: f.seedKey ?? null,
    barcode: f.barcode ?? null,
    name: f.name.trim(),
    search_name: normalizeSearchText(`${f.name} ${f.brand ?? ''}`),
    brand: f.brand ?? null,
    category: f.category ?? null,
    source: f.source,
    kcal_100g: f.kcal100g,
    protein_100g: f.protein100g,
    carbs_100g: f.carbs100g,
    fat_100g: f.fat100g,
    fiber_100g: f.fiber100g ?? null,
    default_serving_g: f.defaultServingG ?? portions[0]?.grams ?? 100,
    portions_json: JSON.stringify(portions),
    ml_label: f.mlLabel ?? null,
    is_favorite: 0,
    use_count: 0,
    last_used_at: null,
    created_at: now,
    updated_at: now,
  };
}

export async function insertFood(db: Db, f: NewFood): Promise<number> {
  const error = validateNewFood(f);
  if (error) throw new Error(error);
  const row = newFoodToRow(f);
  validateFoodRow(row);
  return db.transaction('rw', db.food_catalog, async () => {
    if (row.barcode && (await db.food_catalog.where('barcode').equals(row.barcode).first())) {
      throw new Error('Ya existe un alimento con ese código de barras.');
    }
    return (await db.food_catalog.add(row)) as number;
  });
}
