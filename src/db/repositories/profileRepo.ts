import type { ActivityLevel, BiologicalSex, Goal, ISODate } from '../../core/types';
import { nowIso, type Db } from '../db';
import { mapProfile, toSqlBool, type Profile, type ProfileRow } from '../models';
import { validateProfileRow } from '../validation';

export interface NewProfile {
  displayName?: string | null;
  sex: BiologicalSex;
  birthDate: ISODate;
  heightCm: number;
  activityLevel: ActivityLevel;
  goal: Goal;
  goalStartedOn: ISODate;
}

export async function getProfile(db: Db): Promise<Profile | null> {
  const row = await db.user_profile.get(1);
  return row ? mapProfile(row) : null;
}

/** Crea o reemplaza el perfil único (id = 1). Reinicia metas y estado de onboarding. */
export async function saveNewProfile(db: Db, p: NewProfile): Promise<void> {
  const existing = await db.user_profile.get(1);
  const now = nowIso();
  const row: ProfileRow = {
    id: 1,
    display_name: p.displayName ?? null,
    sex: p.sex,
    birth_date: p.birthDate,
    height_cm: p.heightCm,
    activity_level: p.activityLevel,
    goal: p.goal,
    goal_started_on: p.goalStartedOn,
    target_kcal: null,
    protein_g: null,
    carbs_g: null,
    fat_g: null,
    last_adjustment_on: null,
    auto_adjust: existing?.auto_adjust ?? 1,
    unit_system: existing?.unit_system ?? 'metric',
    onboarding_done: 0,
    created_at: existing?.created_at ?? now,
    updated_at: now,
  };
  validateProfileRow(row as unknown as Record<string, unknown>);
  await db.user_profile.put(row);
}

export interface ProfilePatch {
  displayName?: string | null;
  heightCm?: number;
  activityLevel?: ActivityLevel;
  goal?: Goal;
  goalStartedOn?: ISODate;
  targetKcal?: number | null;
  proteinG?: number | null;
  carbsG?: number | null;
  fatG?: number | null;
  lastAdjustmentOn?: ISODate | null;
  focus?: ProfileRow['focus'];
  autoAdjust?: boolean;
  onboardingDone?: boolean;
}

const PATCH_COLUMNS: { [K in keyof Required<ProfilePatch>]: keyof ProfileRow } = {
  displayName: 'display_name',
  heightCm: 'height_cm',
  activityLevel: 'activity_level',
  goal: 'goal',
  goalStartedOn: 'goal_started_on',
  targetKcal: 'target_kcal',
  proteinG: 'protein_g',
  carbsG: 'carbs_g',
  fatG: 'fat_g',
  lastAdjustmentOn: 'last_adjustment_on',
  focus: 'focus',
  autoAdjust: 'auto_adjust',
  onboardingDone: 'onboarding_done',
};

export async function updateProfile(db: Db, patch: ProfilePatch): Promise<void> {
  const current = await db.user_profile.get(1);
  if (!current) throw new Error('No hay perfil configurado.');
  const next: Record<string, unknown> = { ...current };
  let changed = false;
  for (const key of Object.keys(patch) as (keyof ProfilePatch)[]) {
    const value = patch[key];
    if (value === undefined) continue;
    next[PATCH_COLUMNS[key]] = typeof value === 'boolean' ? toSqlBool(value) : value;
    changed = true;
  }
  if (!changed) return;
  next.updated_at = nowIso();
  validateProfileRow(next);
  await db.user_profile.put(next as unknown as ProfileRow);
}

export async function savePlanTargets(
  db: Db,
  t: { targetKcal: number; proteinG: number; carbsG: number; fatG: number },
): Promise<void> {
  await updateProfile(db, { targetKcal: t.targetKcal, proteinG: t.proteinG, carbsG: t.carbsG, fatG: t.fatG });
}
