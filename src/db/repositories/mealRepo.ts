import type { ISODate } from '../../core/types';
import { nowIso, type Db } from '../db';
import { mapMeal, type DailyTotals, type EntryMethod, type Meal, type MealRow, type MealType } from '../models';
import { validateMealRow } from '../validation';

export interface NewMeal {
  date: ISODate;
  mealType: MealType;
  foodId: number | null;
  foodName: string;
  grams: number | null;
  portionLabel?: string | null;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  entryMethod: EntryMethod;
  mlConfidence?: number | null;
}

export async function addMeal(db: Db, m: NewMeal): Promise<number> {
  if (m.grams !== null && !(m.grams > 0)) throw new RangeError('La cantidad debe ser mayor que 0 g.');
  if (![m.kcal, m.proteinG, m.carbsG, m.fatG].every((n) => Number.isFinite(n) && n >= 0)) {
    throw new RangeError('Los valores nutricionales deben ser números positivos.');
  }
  const now = nowIso();
  const row: Omit<MealRow, 'id'> = {
    eaten_on: m.date,
    meal_type: m.mealType,
    food_id: m.foodId,
    food_name: m.foodName,
    grams: m.grams,
    portion_label: m.portionLabel ?? null,
    kcal: m.kcal,
    protein_g: m.proteinG,
    carbs_g: m.carbsG,
    fat_g: m.fatG,
    entry_method: m.entryMethod,
    ml_confidence: m.mlConfidence ?? null,
    created_at: now,
    updated_at: now,
  };
  validateMealRow(row);
  return (await db.daily_meals.add(row)) as number;
}

const MEAL_ORDER: Record<MealType, number> = { breakfast: 1, lunch: 2, snack: 3, dinner: 4 };

export async function getMealsForDate(db: Db, date: ISODate): Promise<Meal[]> {
  const rows = await db.daily_meals.where('eaten_on').equals(date).toArray();
  return rows
    .sort((a, b) => MEAL_ORDER[a.meal_type] - MEAL_ORDER[b.meal_type] || a.created_at.localeCompare(b.created_at) || a.id - b.id)
    .map(mapMeal);
}

export async function getDailyTotals(db: Db, date: ISODate): Promise<DailyTotals> {
  const rows = await db.daily_meals.where('eaten_on').equals(date).toArray();
  const sum = (k: 'kcal' | 'protein_g' | 'carbs_g' | 'fat_g') => rows.reduce((s, r) => s + r[k], 0);
  return {
    kcal: Math.round(sum('kcal')),
    proteinG: Math.round(sum('protein_g')),
    carbsG: Math.round(sum('carbs_g')),
    fatG: Math.round(sum('fat_g')),
    entries: rows.length,
  };
}

export async function deleteMeal(db: Db, id: number): Promise<void> {
  await db.daily_meals.delete(id);
}
