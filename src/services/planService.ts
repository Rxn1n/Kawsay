import { BODY_FAT_PLAUSIBLE_RANGE, bodyComposition } from '../core/anthropometry';
import { ageFromBirthDate, birthDateFromAge, diffInDays } from '../core/dateUtils';
import { computeEnergyPlan } from '../core/metabolism';
import type {
  ActivityLevel,
  BiologicalSex,
  BodyFatEstimate,
  EnergyPlan,
  Goal,
  ISODate,
  KnownBodyFatSource,
  MetabolicProfile,
} from '../core/types';
import type { BodyAssessment, Profile } from '../db/models';
import {
  addBodyAssessment,
  getActiveAssessment,
  getLatestWeight,
  getProfile,
  savePlanTargets,
  saveNewProfile,
  updateProfile,
  upsertWeight,
} from '../db/repositories';
import type { Db } from '../db/db';

/** Días a partir de los cuales se sugiere repetir la evaluación corporal. */
export const ASSESSMENT_STALE_DAYS = 60;

export interface PlanContext {
  profile: Profile;
  age: number;
  weightKg: number;
  weightDate: ISODate;
  /** % graso actual estimado (masa magra constante desde la última evaluación). */
  bodyFatPct: number | null;
  assessment: BodyAssessment | null;
  assessmentAgeDays: number | null;
  plan: EnergyPlan;
}

/**
 * Proyecta el % graso de la última evaluación al peso actual suponiendo masa
 * magra constante. Es más realista que mantener el % fijo cuando el peso cambia
 * durante una definición o un volumen moderado.
 */
export function projectBodyFat(
  assessment: BodyAssessment,
  currentWeightKg: number,
  sex: BiologicalSex,
): number | null {
  const projected = (1 - assessment.leanMassKg / currentWeightKg) * 100;
  const { min, max } = BODY_FAT_PLAUSIBLE_RANGE[sex];
  if (!Number.isFinite(projected) || projected < min || projected > max) return null;
  return Math.round(projected * 10) / 10;
}

export function toMetabolicProfile(
  profile: Profile,
  age: number,
  weightKg: number,
  bodyFatPct: number | null,
): MetabolicProfile {
  return {
    sex: profile.sex,
    age,
    heightCm: profile.heightCm,
    weightKg,
    activityLevel: profile.activityLevel,
    goal: age < 18 ? 'maintain' : profile.goal,
    bodyFatPct,
  };
}

export async function loadPlanContext(
  db: Db,
  today: ISODate,
  options: { resetTarget?: boolean } = {},
): Promise<PlanContext | null> {
  const profile = await getProfile(db);
  if (!profile) return null;
  const weight = await getLatestWeight(db, today);
  if (!weight) return null;
  const assessment = await getActiveAssessment(db);
  const age = ageFromBirthDate(profile.birthDate, today);
  const bodyFatPct = assessment ? projectBodyFat(assessment, weight.weightKg, profile.sex) : null;
  const plan = computeEnergyPlan(toMetabolicProfile(profile, age, weight.weightKg, bodyFatPct), {
    currentTargetKcal: age < 18 || options.resetTarget ? null : profile.targetKcal,
  });
  return {
    profile,
    age,
    weightKg: weight.weightKg,
    weightDate: weight.date,
    bodyFatPct,
    assessment,
    assessmentAgeDays: assessment ? diffInDays(assessment.date, today) : null,
    plan,
  };
}

/**
 * Recalcula el plan y guarda meta + macros en el perfil.
 * - `resetTarget: false` (por defecto) conserva la meta calórica ajustada por la
 *   regulación semanal y solo actualiza macros (p. ej. tras registrar peso).
 * - `resetTarget: true` vuelve a la meta teórica (tras cambiar objetivo o actividad).
 */
export async function recalculatePlan(
  db: Db,
  today: ISODate,
  options: { resetTarget?: boolean } = {},
): Promise<PlanContext | null> {
  const ctx = await loadPlanContext(db, today, options);
  if (!ctx) return null;
  if (ctx.age < 18) {
    await updateProfile(db, { goal: 'maintain', autoAdjust: false, targetKcal: null, proteinG: null, carbsG: null, fatG: null });
    return ctx;
  }
  await savePlanTargets(db, {
    targetKcal: ctx.plan.targetKcal,
    proteinG: ctx.plan.macros.proteinG,
    carbsG: ctx.plan.macros.carbsG,
    fatG: ctx.plan.macros.fatG,
  });
  return {
    ...ctx,
    profile: {
      ...ctx.profile,
      targetKcal: ctx.plan.targetKcal,
      proteinG: ctx.plan.macros.proteinG,
      carbsG: ctx.plan.macros.carbsG,
      fatG: ctx.plan.macros.fatG,
    },
  };
}

export async function logWeight(db: Db, date: ISODate, weightKg: number, today: ISODate): Promise<void> {
  await upsertWeight(db, date, weightKg);
  await recalculatePlan(db, today);
}

/** Cambiar el objetivo reinicia la meta y el reloj de la regulación semanal. */
export async function changeGoal(db: Db, goal: Goal, today: ISODate): Promise<void> {
  await updateProfile(db, { goal, goalStartedOn: today, lastAdjustmentOn: null });
  await recalculatePlan(db, today, { resetTarget: true });
}

/** Cambiar la actividad cambia el TDEE estimado: la meta vuelve a la teórica. */
export async function changeActivityLevel(db: Db, activityLevel: ActivityLevel, today: ISODate): Promise<void> {
  await updateProfile(db, { activityLevel });
  await recalculatePlan(db, today, { resetTarget: true });
}

// ───────────────────────────── Onboarding ─────────────────────────────

export interface OnboardingBodyFat {
  estimate: BodyFatEstimate;
  neckCm?: number | null;
  waistCm?: number | null;
  hipCm?: number | null;
  knownSource?: KnownBodyFatSource | null;
  visualReferenceId?: string | null;
}

export interface OnboardingInput {
  displayName?: string | null;
  sex: BiologicalSex;
  age: number;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  goal: Goal;
  bodyFat: OnboardingBodyFat | null;
}

/** Plan de vista previa (sin tocar la base de datos) para la última pantalla del onboarding. */
export function previewPlan(input: OnboardingInput): EnergyPlan {
  return computeEnergyPlan({
    sex: input.sex,
    age: input.age,
    heightCm: input.heightCm,
    weightKg: input.weightKg,
    activityLevel: input.activityLevel,
    goal: input.age < 18 ? 'maintain' : input.goal,
    bodyFatPct: input.bodyFat?.estimate.bodyFatPct ?? null,
  });
}

export async function completeOnboarding(db: Db, input: OnboardingInput, today: ISODate): Promise<EnergyPlan> {
  const plan = previewPlan(input);
  // Transacción Dexie: perfil, peso y evaluación se guardan juntos o no se guarda nada.
  await db.transaction('rw', [db.user_profile, db.weight_logs, db.body_assessments], async () => {
    await saveNewProfile(db, {
      displayName: input.displayName ?? null,
      sex: input.sex,
      birthDate: birthDateFromAge(input.age, today),
      heightCm: input.heightCm,
      activityLevel: input.activityLevel,
      goal: input.age < 18 ? 'maintain' : input.goal,
      goalStartedOn: today,
    });
    await upsertWeight(db, today, input.weightKg);

    if (input.bodyFat) {
      const e = input.bodyFat.estimate;
      const comp = bodyComposition(input.weightKg, e.bodyFatPct, { lowPct: e.lowPct, highPct: e.highPct });
      await addBodyAssessment(
        db,
        {
          date: today,
          method: e.method,
          bodyFatPct: e.bodyFatPct,
          lowPct: e.lowPct,
          highPct: e.highPct,
          uncertaintyPct: e.uncertaintyPct,
          weightKg: input.weightKg,
          leanMassKg: comp.leanMassKg,
          fatMassKg: comp.fatMassKg,
          neckCm: input.bodyFat.neckCm ?? null,
          waistCm: input.bodyFat.waistCm ?? null,
          hipCm: input.bodyFat.hipCm ?? null,
          knownSource: input.bodyFat.knownSource ?? null,
          visualReferenceId: input.bodyFat.visualReferenceId ?? null,
        },
      );
    }

    await updateProfile(db, {
      ...(input.age < 18 ? {
        focus: input.goal === 'bulk' ? 'strength' : input.goal === 'cut' ? 'agility' : 'energy',
        autoAdjust: false,
      } : {
        targetKcal: plan.targetKcal,
        proteinG: plan.macros.proteinG,
        carbsG: plan.macros.carbsG,
        fatG: plan.macros.fatG,
      }),
      onboardingDone: true,
    });
  });
  return plan;
}
