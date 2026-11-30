import type { Food, MealType } from '../db/models';

export interface Nutrients {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
}

const round1 = (n: number): number => Math.round(n * 10) / 10;

/** Nutrientes de una cantidad en gramos a partir de los valores por 100 g. */
export function nutrientsForGrams(food: Pick<Food, 'kcal100g' | 'protein100g' | 'carbs100g' | 'fat100g'>, grams: number): Nutrients {
  const f = grams > 0 && Number.isFinite(grams) ? grams / 100 : 0;
  return {
    kcal: Math.round(food.kcal100g * f),
    proteinG: round1(food.protein100g * f),
    carbsG: round1(food.carbs100g * f),
    fatG: round1(food.fat100g * f),
  };
}

export const MEAL_TYPES: readonly MealType[] = ['breakfast', 'lunch', 'snack', 'dinner'];

export const MEAL_TYPE_LABELS: Record<MealType, string> = {
  breakfast: 'Desayuno',
  lunch: 'Almuerzo',
  snack: 'Snack',
  dinner: 'Cena',
};

/** Comida sugerida según la hora local. */
export function defaultMealType(now: Date = new Date()): MealType {
  const minutes = now.getHours() * 60 + now.getMinutes();
  if (minutes < 10 * 60 + 30) return 'breakfast';
  if (minutes < 15 * 60) return 'lunch';
  if (minutes < 18 * 60 + 30) return 'snack';
  return 'dinner';
}

/** Interpreta números escritos con coma o punto decimal. Devuelve NaN si no es válido. */
export function parseDecimal(text: string): number {
  const cleaned = text.trim().replace(',', '.');
  if (cleaned === '' || !/^\d*\.?\d+$|^\d+\.$/.test(cleaned)) return Number.NaN;
  return Number(cleaned);
}

/** Suma `delta` gramos sin bajar de un mínimo. */
export function stepGrams(current: number, delta: number, min = 5): number {
  const base = Number.isFinite(current) ? current : 0;
  return Math.max(min, Math.round(base + delta));
}
