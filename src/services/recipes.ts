import type { Db } from '../db/db';
import { mapFood, type Food, type FoodRow, type MealType } from '../db/models';
import { addMeal } from '../db/repositories/mealRepo';
import { markFoodUsed } from '../db/repositories/foodRepo';
import { nutrientsForGrams } from '../lib/nutrition';
import { newFoodToRow, validateNewFood, type NewFood } from '../db/repositories/foodRepo';
import { validateFoodRow } from '../db/validation';

export interface Ingredient {
  food: Food;
  grams: number;
  hint?: string;
}

export function recipeFood(name: string, ingredients: Ingredient[], servings: number): NewFood {
  if (!ingredients.length) throw new Error('Añade al menos un ingrediente.');
  if (!Number.isInteger(servings) || servings < 1 || servings > 100) throw new Error('Elige de 1 a 100 porciones enteras.');
  if (ingredients.some(i => !Number.isFinite(i.grams) || i.grams <= 0 || i.grams > 5000)) {
    throw new Error('Revisa los gramos de cada ingrediente.');
  }
  const total = ingredients.reduce((s, i) => s + i.grams, 0);
  const grams = Math.round(total / servings * 10) / 10;
  if (grams < 1 || grams > 5000) throw new Error('Revisa el número de porciones y el peso total.');
  const weighted = (k: 'kcal100g' | 'protein100g' | 'carbs100g' | 'fat100g') =>
    ingredients.reduce((s, i) => s + i.food[k] * i.grams, 0) / total;
  return {
    name: name.trim(), source: 'user', category: 'receta', defaultServingG: grams,
    portions: [{ label: '1 porción', grams }, ...(servings > 1 && total <= 5000 ? [{ label: 'Receta completa', grams: total }] : [])],
    kcal100g: weighted('kcal100g'), protein100g: weighted('protein100g'),
    carbs100g: weighted('carbs100g'), fat100g: weighted('fat100g'),
  };
}

export type RecipeRevision = Pick<FoodRow, 'id' | 'updated_at' | 'recipe_json'>;

function checkRevision(row: FoodRow | undefined, revision: RecipeRevision) {
  if (!row?.recipe_json || row.source !== 'user') throw new Error('La receta ya no está disponible.');
  if (row.updated_at !== revision.updated_at || row.recipe_json !== revision.recipe_json) {
    throw new Error('La receta cambió en otra ventana. Vuelve a abrirla o guarda una copia.');
  }
  return row;
}

/** Los platos guardados pueden contener otras recetas. Nunca aceptar dependencias circulares. */
async function checkComponents(db: Db, items: Ingredient[], editing?: number) {
  const pending = items.map(i => i.food.id);
  const visited = new Set<number>();
  while (pending.length) {
    const id = pending.pop()!;
    if (id === editing) throw new Error('Una receta no puede contenerse a sí misma.');
    if (visited.has(id)) continue;
    visited.add(id);
    const row = await db.food_catalog.get(id);
    if (!row) throw new Error('Falta un ingrediente. Vuelve a seleccionarlo.');
    if (row.recipe_json) {
      for (const item of recipeDetails(row.recipe_json).items) pending.push(item.foodId);
    }
  }
}

export async function saveRecipe(db: Db, name: string, ingredients: Ingredient[], servings: number, revision?: RecipeRevision) {
  const food = recipeFood(name, ingredients, servings);
  const invalid = validateNewFood(food);
  if (invalid) throw new Error(invalid);
  const row = newFoodToRow(food);
  row.recipe_json = JSON.stringify({ servings, items: ingredients.map(i => ({
    foodId: i.food.id, name: i.food.name, grams: i.grams,
  })) });
  validateFoodRow(row);
  return db.transaction('rw', db.food_catalog, async () => {
    await checkComponents(db, ingredients, revision?.id);
    if (!revision) return (await db.food_catalog.add(row)) as number;
    const current = checkRevision(await db.food_catalog.get(revision.id), revision);
    await db.food_catalog.put({
      ...row, id: current.id, created_at: current.created_at,
      is_favorite: current.is_favorite, use_count: current.use_count, last_used_at: current.last_used_at,
      updated_at: new Date(Math.max(Date.now(), (Date.parse(current.updated_at) || 0) + 1)).toISOString(),
    });
    return current.id;
  });
}

export async function readRecipe(db: Db, id: number) {
  return db.transaction('r', db.food_catalog, async () => {
    const row = await db.food_catalog.get(id);
    if (!row?.recipe_json) throw new Error('La receta ya no está disponible.');
    const { items, servings } = recipeDetails(row.recipe_json);
    const foods = await db.food_catalog.bulkGet(items.map(i => i.foodId));
    const ingredients = items.map((item, idx) => {
      const food = foods[idx];
      if (!food) throw new Error('No se encontró el ingrediente ' + item.name + '.');
      return { food: mapFood(food), grams: item.grams };
    });
    return { row, ingredients, servings };
  });
}

export async function removeRecipe(db: Db, revision: RecipeRevision) {
  await db.transaction('rw', [db.food_catalog, db.daily_meals], async () => {
    checkRevision(await db.food_catalog.get(revision.id), revision);
    const parent = await db.food_catalog.filter(f => !!f.recipe_json &&
      recipeDetails(f.recipe_json).items.some(i => i.foodId === revision.id)).first();
    if (parent) throw new Error('Primero quítala de la receta «' + parent.name + '».');
    // El diario tiene su propia copia del nombre, la cantidad y los nutrientes.
    await db.daily_meals.where('food_id').equals(revision.id).modify({ food_id: null });
    await db.food_catalog.delete(revision.id);
  });
}

/** Una acción para toda la comida, con filas independientes y corregibles en el diario. */
export async function logPlate(db: Db, ingredients: Ingredient[], date: string, mealType: MealType, requestId: string, photo = false) {
  if (!ingredients.length || !requestId) throw new Error('Añade al menos un alimento.');
  return db.transaction('rw', [db.daily_meals, db.food_catalog], async () => {
    const prefix = 'plate:' + requestId + ':';
    if (await db.daily_meals.where('request_id').startsWith(prefix).count()) return;
    for (const [index, { food, grams, hint }] of ingredients.entries()) {
      if (!Number.isFinite(grams) || grams <= 0 || grams > 5000) throw new Error('Revisa las cantidades del plato.');
      if (!(await db.food_catalog.get(food.id))) throw new Error('Falta un ingrediente en el catálogo.');
      await addMeal(db, {
        date, mealType, foodId: food.id, foodName: food.name, grams,
        ...nutrientsForGrams(food, grams), entryMethod: photo ? 'photo' : 'manual',
        photoHint: photo && hint ? 'area:' + hint : null,
      }, prefix + index);
      await markFoodUsed(db, food.id);
    }
  });
}

export function recipeDetails(json: string) {
  const data = JSON.parse(json);
  if (!Number.isInteger(data?.servings) || data.servings < 1 || data.servings > 100 ||
    !Array.isArray(data.items) || !data.items.length || !data.items.every((i: Record<string, unknown>) =>
      i && Number.isSafeInteger(i.foodId) && typeof i.name === 'string' &&
      typeof i.grams === 'number' && i.grams > 0 && i.grams <= 5000)) throw new Error('Ingredientes de receta inválidos.');
  return data as { servings: number; items: { foodId: number; name: string; grams: number }[] };
}
