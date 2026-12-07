import { addDays } from '../core/dateUtils';
import type { ISODate } from '../core/types';
import type { DailyTotals, Meal } from '../db/models';
import { getDailyTotals, getMealsForDate, getWeightOn, getWeightsBetween } from '../db/repositories';
import type { Db } from '../db/db';
import { loadPlanContext, type PlanContext } from './planService';
import { runWeeklyRegulationIfDue, type WeeklyCheck } from './weeklyRegulation';

export interface DashboardData {
  ctx: PlanContext;
  totals: DailyTotals;
  meals: Meal[];
  weekly: WeeklyCheck;
  todayWeightKg: number | null;
  /** Promedio de los últimos 7 días con registro (null si no hay datos). */
  weekAvgKg: number | null;
  /** Diferencia con el promedio de la semana anterior. */
  weekAvgDeltaKg: number | null;
  /** Calorías de los últimos 7 días (el último es hoy). */
  week: { date: ISODate; kcal: number }[];
  /** Días seguidos con al menos una comida registrada. */
  streak: number;
  /** Pesos de los últimos 14 días, para la mini gráfica. */
  weights: { date: ISODate; weightKg: number }[];
}

/** Días consecutivos con registro, contando hoy si ya hay algo (o desde ayer). */
export function loggingStreak(daysWithMeals: ReadonlySet<ISODate>, today: ISODate): number {
  let day = daysWithMeals.has(today) ? today : addDays(today, -1);
  let streak = 0;
  while (daysWithMeals.has(day)) {
    streak += 1;
    day = addDays(day, -1);
  }
  return streak;
}

function average(values: number[]): number | null {
  if (values.length === 0) return null;
  return Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 100) / 100;
}

export type DashboardSnapshot = Omit<DashboardData, 'weekly'>;

/**
 * Lectura pura (sin escrituras): apta para `useLiveQuery`, que la vuelve a
 * ejecutar automáticamente cuando cambian las tablas que consulta.
 */
export async function loadDashboardData(db: Db, today: ISODate): Promise<DashboardSnapshot | null> {
  const ctx = await loadPlanContext(db, today);
  if (!ctx) return null;

  const [totals, meals, todayWeight, last14, recentMeals] = await Promise.all([
    getDailyTotals(db, today),
    getMealsForDate(db, today),
    getWeightOn(db, today),
    getWeightsBetween(db, addDays(today, -13), today),
    db.daily_meals.where('eaten_on').between(addDays(today, -89), today, true, true).toArray(),
  ]);
  const kcalByDay = new Map<ISODate, number>();
  for (const m of recentMeals) kcalByDay.set(m.eaten_on, (kcalByDay.get(m.eaten_on) ?? 0) + m.kcal);
  const week = Array.from({ length: 7 }, (_, i) => {
    const date = addDays(today, i - 6);
    return { date, kcal: Math.round(kcalByDay.get(date) ?? 0) };
  });
  const currentFrom = addDays(today, -6);
  const current = last14.filter((w) => w.date >= currentFrom).map((w) => w.weightKg);
  const previous = last14.filter((w) => w.date < currentFrom).map((w) => w.weightKg);
  const weekAvgKg = average(current);
  const prevAvg = average(previous);

  return {
    ctx,
    totals,
    meals,
    todayWeightKg: todayWeight?.weightKg ?? null,
    week,
    streak: loggingStreak(new Set(kcalByDay.keys()), today),
    weights: last14.map((w) => ({ date: w.date, weightKg: w.weightKg })),
    weekAvgKg,
    weekAvgDeltaKg:
      weekAvgKg !== null && prevAvg !== null ? Math.round((weekAvgKg - prevAvg) * 100) / 100 : null,
  };
}

/** Ejecuta la regulación semanal si toca y después carga los datos del Dashboard. */
export async function loadDashboard(db: Db, today: ISODate): Promise<DashboardData | null> {
  const weekly = await runWeeklyRegulationIfDue(db, today);
  const data = await loadDashboardData(db, today);
  return data ? { ...data, weekly } : null;
}
