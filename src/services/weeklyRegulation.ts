import { addDays, diffInDays } from '../core/dateUtils';
import { ADJUSTMENT_COOLDOWN_DAYS, evaluateWeeklyAdjustment } from '../core/metabolism';
import type { ISODate, WeeklyAdjustmentResult } from '../core/types';
import type { AdjustmentRecord } from '../db/models';
import {
  DECISIVE_STATUSES,
  getLatestDecisiveAdjustment,
  getWeightsBetween,
  insertAdjustment,
  updateProfile,
} from '../db/repositories';
import type { Db } from '../db/db';
import { loadPlanContext, recalculatePlan } from './planService';

export interface WeeklyCheck {
  /** Resultado calculado en esta ejecución (null si no tocaba revisar). */
  result: WeeklyAdjustmentResult | null;
  /** Última evaluación con datos suficientes guardada en el historial. */
  lastRecord: AdjustmentRecord | null;
  /** Días que faltan para la próxima revisión, si se conoce. */
  nextCheckInDays: number | null;
  autoAdjustEnabled: boolean;
}

const isDecisive = (status: WeeklyAdjustmentResult['status']): boolean =>
  (DECISIVE_STATUSES as readonly string[]).includes(status);

/**
 * Ejecuta la regulación semanal si corresponde. Seguro de llamar en cada
 * apertura del Dashboard:
 *  - Solo guarda evaluaciones con datos suficientes, como máximo una cada 7 días.
 *  - Si hay que ajustar, actualiza la meta y recalcula los macros.
 *  - Los estados informativos (faltan datos, objetivo reciente) se devuelven
 *    para mostrarlos pero no se guardan, así no bloquean una revisión mañana.
 */
export async function runWeeklyRegulationIfDue(db: Db, today: ISODate): Promise<WeeklyCheck> {
  // Serializa pestañas y montajes concurrentes. Un error revierte también el historial.
  return db.transaction('rw', [db.user_profile, db.weight_logs, db.body_assessments, db.calorie_adjustments],
    async () => await evaluateOnce(db, today));
}

async function evaluateOnce(db: Db, today: ISODate): Promise<WeeklyCheck> {
  const ctx = await loadPlanContext(db, today);
  const lastRecord = await getLatestDecisiveAdjustment(db);
  if (!ctx) return { result: null, lastRecord, nextCheckInDays: null, autoAdjustEnabled: false };

  const { profile, plan } = ctx;
  if (ctx.age < 18 || !profile.autoAdjust) {
    return { result: null, lastRecord, nextCheckInDays: null, autoAdjustEnabled: false };
  }

  if (lastRecord) {
    const since = diffInDays(lastRecord.date, today);
    if (since < ADJUSTMENT_COOLDOWN_DAYS) {
      return {
        result: null,
        lastRecord,
        nextCheckInDays: ADJUSTMENT_COOLDOWN_DAYS - since,
        autoAdjustEnabled: true,
      };
    }
  }

  const logs = await getWeightsBetween(db, addDays(today, -13), today);
  const currentTarget = profile.targetKcal ?? plan.targetKcal;
  const result = evaluateWeeklyAdjustment({
    logs: logs.map((l) => ({ date: l.date, weightKg: l.weightKg })),
    goal: profile.goal,
    currentTargetKcal: currentTarget,
    referenceDate: today,
    tdee: plan.tdee,
    calorieFloor: plan.calorieFloor,
    goalStartDate: profile.goalStartedOn,
    lastAdjustmentDate: lastRecord?.date ?? null,
  });

  if (!isDecisive(result.status)) {
    return { result, lastRecord, nextCheckInDays: null, autoAdjustEnabled: true };
  }

  await insertAdjustment(db, today, profile.goal, result);
  if (result.adjusted) {
    await updateProfile(db, { targetKcal: result.newTargetKcal, lastAdjustmentOn: today });
    await recalculatePlan(db, today);
  }
  const saved = await getLatestDecisiveAdjustment(db);
  return {
    result,
    lastRecord: saved,
    nextCheckInDays: ADJUSTMENT_COOLDOWN_DAYS,
    autoAdjustEnabled: true,
  };
}
