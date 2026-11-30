import type { Goal, ISODate, WeeklyAdjustmentResult } from '../../core/types';
import { nowIso, type Db } from '../db';
import { mapAdjustment, type AdjustmentRecord, type AdjustmentRow } from '../models';
import { validateAdjustmentRow } from '../validation';

/** Estados que representan una evaluación real (con datos suficientes). */
export const DECISIVE_STATUSES = ['on_track', 'below_range', 'above_range'] as const;

const newestFirst = (a: AdjustmentRow, b: AdjustmentRow) => b.evaluated_on.localeCompare(a.evaluated_on) || b.id - a.id;

export async function insertAdjustment(db: Db, date: ISODate, goal: Goal, r: WeeklyAdjustmentResult): Promise<number> {
  const row: Omit<AdjustmentRow, 'id'> = {
    evaluated_on: date,
    goal,
    status: r.status,
    previous_kcal: r.previousTargetKcal,
    new_kcal: r.newTargetKcal,
    delta_kcal: r.deltaKcal,
    previous_week_avg_kg: r.previousWeekAvgKg,
    current_week_avg_kg: r.currentWeekAvgKg,
    observed_rate_pct: r.observedRatePct,
    reason: r.reason,
    created_at: nowIso(),
  };
  validateAdjustmentRow(row);
  return (await db.calorie_adjustments.add(row)) as number;
}

export async function getLatestDecisiveAdjustment(db: Db): Promise<AdjustmentRecord | null> {
  const rows = await db.calorie_adjustments.toArray();
  const row = rows
    .filter((r) => (DECISIVE_STATUSES as readonly string[]).includes(r.status))
    .sort(newestFirst)[0];
  return row ? mapAdjustment(row) : null;
}

export async function listAdjustments(db: Db, limit = 20): Promise<AdjustmentRecord[]> {
  const rows = await db.calorie_adjustments.toArray();
  return rows.sort(newestFirst).slice(0, limit).map(mapAdjustment);
}
