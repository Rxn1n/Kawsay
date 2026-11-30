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

  const [totals, meals, todayWeight, last14] = await Promise.all([
    getDailyTotals(db, today),
    getMealsForDate(db, today),
    getWeightOn(db, today),
    getWeightsBetween(db, addDays(today, -13), today),
  ]);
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
