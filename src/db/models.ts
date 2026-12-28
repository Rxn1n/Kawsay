import { readScan, type ScanInfo } from '../core/scan';
import type {
  ActivityLevel,
  AdjustmentStatus,
  BiologicalSex,
  BodyFatMethod,
  Goal,
  ISODate,
  KnownBodyFatSource,
} from '../core/types';
import type { SilhouetteCalibration } from '../core/anthropometry';

/**
 * Filas tal como se guardan en IndexedDB (snake_case, mismas columnas que el
 * esquema SQLite original, de modo que los respaldos JSON son compatibles) y
 * modelos de dominio (camelCase) que consume la UI.
 * Los booleanos se guardan como 0/1, igual que en SQLite (IndexedDB no indexa booleanos).
 */

export const fromSqlBool = (v: number | null | undefined): boolean => v === 1;
export const toSqlBool = (v: boolean): number => (v ? 1 : 0);

// ───────────────────────────── Perfil ─────────────────────────────

export type Focus = 'strength' | 'agility' | 'energy';

export interface ProfileRow {
  focus?: Focus | null;
  id: number;
  display_name: string | null;
  sex: BiologicalSex;
  birth_date: ISODate;
  height_cm: number;
  activity_level: ActivityLevel;
  goal: Goal;
  goal_started_on: ISODate;
  target_kcal: number | null;
  protein_g: number | null;
  carbs_g: number | null;
  fat_g: number | null;
  last_adjustment_on: ISODate | null;
  auto_adjust: number;
  unit_system: 'metric' | 'imperial';
  onboarding_done: number;
  created_at: string;
  updated_at: string;
}

export interface Profile {
  focus?: Focus | null;
  displayName: string | null;
  sex: BiologicalSex;
  birthDate: ISODate;
  heightCm: number;
  activityLevel: ActivityLevel;
  goal: Goal;
  goalStartedOn: ISODate;
  targetKcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  lastAdjustmentOn: ISODate | null;
  autoAdjust: boolean;
  unitSystem: 'metric' | 'imperial';
  onboardingDone: boolean;
}

export function mapProfile(r: ProfileRow): Profile {
  return {
    displayName: r.display_name,
    sex: r.sex,
    birthDate: r.birth_date,
    focus: r.focus,
    heightCm: r.height_cm,
    activityLevel: r.activity_level,
    goal: r.goal,
    goalStartedOn: r.goal_started_on,
    targetKcal: r.target_kcal,
    proteinG: r.protein_g,
    carbsG: r.carbs_g,
    fatG: r.fat_g,
    lastAdjustmentOn: r.last_adjustment_on,
    autoAdjust: fromSqlBool(r.auto_adjust),
    unitSystem: r.unit_system,
    onboardingDone: fromSqlBool(r.onboarding_done),
  };
}

// ───────────────────────────── Peso ─────────────────────────────

export interface WeightRow {
  id: number;
  logged_on: ISODate;
  weight_kg: number;
  note: string | null;
  created_at: string;
  updated_at: string;
}

export interface WeightEntry {
  id: number;
  date: ISODate;
  weightKg: number;
  note: string | null;
}

export const mapWeight = (r: WeightRow): WeightEntry => ({
  id: r.id,
  date: r.logged_on,
  weightKg: r.weight_kg,
  note: r.note,
});

// ───────────────────────────── Alimentos ─────────────────────────────

export type FoodSource = 'seed' | 'open_food_facts' | 'user';

export interface Portion {
  label: string;
  grams: number;
}

export interface FoodRow {
  recipe_json?: string | null;
  id: number;
  seed_key: string | null;
  barcode: string | null;
  name: string;
  search_name: string;
  brand: string | null;
  category: string | null;
  source: FoodSource;
  kcal_100g: number;
  protein_100g: number;
  carbs_100g: number;
  fat_100g: number;
  fiber_100g: number | null;
  default_serving_g: number;
  portions_json: string;
  ml_label: string | null;
  is_favorite: number;
  use_count: number;
  last_used_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface Food {
  id: number;
  seedKey: string | null;
  barcode: string | null;
  name: string;
  brand: string | null;
  category: string | null;
  source: FoodSource;
  kcal100g: number;
  protein100g: number;
  carbs100g: number;
  fat100g: number;
  fiber100g: number | null;
  defaultServingG: number;
  portions: Portion[];
  isFavorite: boolean;
  useCount: number;
  lastUsedAt: string | null;
}

/** Lee `portions_json` tolerando datos corruptos (devuelve solo porciones válidas). */
export function parsePortions(json: string | null | undefined): Portion[] {
  if (!json) return [];
  try {
    const value: unknown = JSON.parse(json);
    if (!Array.isArray(value)) return [];
    return value.filter(
      (p): p is Portion =>
        typeof p === 'object' &&
        p !== null &&
        typeof (p as Portion).label === 'string' &&
        typeof (p as Portion).grams === 'number' &&
        (p as Portion).grams > 0,
    );
  } catch {
    return [];
  }
}

export const mapFood = (r: FoodRow): Food => ({
  id: r.id,
  seedKey: r.seed_key,
  barcode: r.barcode,
  name: r.name,
  brand: r.brand,
  category: r.category,
  source: r.source,
  kcal100g: r.kcal_100g,
  protein100g: r.protein_100g,
  carbs100g: r.carbs_100g,
  fat100g: r.fat_100g,
  fiber100g: r.fiber_100g,
  defaultServingG: r.default_serving_g,
  portions: parsePortions(r.portions_json),
  isFavorite: fromSqlBool(r.is_favorite),
  useCount: r.use_count,
  lastUsedAt: r.last_used_at,
});

// ───────────────────────────── Comidas ─────────────────────────────

export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type EntryMethod = 'search' | 'barcode' | 'photo' | 'manual' | 'quick_add';

export interface MealRow {
  request_id?: string | null;
  photo_hint?: string | null;
  id: number;
  eaten_on: ISODate;
  meal_type: MealType;
  food_id: number | null;
  food_name: string;
  grams: number | null;
  portion_label: string | null;
  kcal: number;
  protein_g: number;
  carbs_g: number;
  fat_g: number;
  entry_method: EntryMethod;
  ml_confidence: number | null;
  created_at: string;
  updated_at: string;
}

export interface Meal {
  id: number;
  date: ISODate;
  mealType: MealType;
  foodId: number | null;
  foodName: string;
  grams: number | null;
  portionLabel: string | null;
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  entryMethod: EntryMethod;
  mlConfidence: number | null;
  createdAt: string;
}

export const mapMeal = (r: MealRow): Meal => ({
  id: r.id,
  date: r.eaten_on,
  mealType: r.meal_type,
  foodId: r.food_id,
  foodName: r.food_name,
  grams: r.grams,
  portionLabel: r.portion_label,
  kcal: r.kcal,
  proteinG: r.protein_g,
  carbsG: r.carbs_g,
  fatG: r.fat_g,
  entryMethod: r.entry_method,
  mlConfidence: r.ml_confidence,
  createdAt: r.created_at,
});

export interface DailyTotals {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  entries: number;
}

// ───────────────────────── Evaluaciones corporales ─────────────────────────

/** `bmi_estimate`: estimación aproximada por IMC, edad y sexo (Deurenberg) cuando no hay otra. */
export type AssessmentMethod = BodyFatMethod | 'combined' | 'bmi_estimate';

export interface BodyAssessmentRow {
  id: number;
  assessed_on: ISODate;
  method: AssessmentMethod;
  body_fat_pct: number;
  body_fat_low_pct: number;
  body_fat_high_pct: number;
  uncertainty_pct: number;
  weight_kg: number;
  lean_mass_kg: number;
  fat_mass_kg: number;
  neck_cm: number | null;
  waist_cm: number | null;
  hip_cm: number | null;
  known_source: KnownBodyFatSource | null;
  visual_reference_id: string | null;
  calibration_json: string | null;
  scan_json?: string | null;
  is_active: number;
  notes: string | null;
  created_at: string;
}

export interface BodyAssessment {
  id: number;
  date: ISODate;
  method: AssessmentMethod;
  bodyFatPct: number;
  lowPct: number;
  highPct: number;
  uncertaintyPct: number;
  weightKg: number;
  leanMassKg: number;
  fatMassKg: number;
  neckCm: number | null;
  waistCm: number | null;
  hipCm: number | null;
  knownSource: KnownBodyFatSource | null;
  visualReferenceId: string | null;
  calibration: SilhouetteCalibration | null;
  scan?: ScanInfo | null;
  isActive: boolean;
  notes: string | null;
}

function parseCalibration(json: string | null): SilhouetteCalibration | null {
  if (!json) return null;
  try {
    const v = JSON.parse(json) as Partial<SilhouetteCalibration>;
    if (typeof v.neck === 'number' && typeof v.waist === 'number' && typeof v.hip === 'number') {
      if (![v.neck, v.waist, v.hip].every(n => n >= 0.75 && n <= 1.25)) return null;
      if (v.view != null && v.view !== 'front' && v.view !== 'dual') return null;
      return { neck: v.neck, waist: v.waist, hip: v.hip, ...(v.view ? { view: v.view } : {}) };
    }
  } catch {
    // ignorar calibraciones corruptas
  }
  return null;
}

export const mapBodyAssessment = (r: BodyAssessmentRow): BodyAssessment => ({
  id: r.id,
  date: r.assessed_on,
  method: r.method,
  bodyFatPct: r.body_fat_pct,
  lowPct: r.body_fat_low_pct,
  highPct: r.body_fat_high_pct,
  uncertaintyPct: r.uncertainty_pct,
  weightKg: r.weight_kg,
  leanMassKg: r.lean_mass_kg,
  fatMassKg: r.fat_mass_kg,
  neckCm: r.neck_cm,
  waistCm: r.waist_cm,
  hipCm: r.hip_cm,
  knownSource: r.known_source,
  visualReferenceId: r.visual_reference_id,
  calibration: parseCalibration(r.calibration_json),
  scan: readScan(r.scan_json),
  isActive: fromSqlBool(r.is_active),
  notes: r.notes,
});

// ───────────────────────── Ajustes calóricos ─────────────────────────

export interface AdjustmentRow {
  id: number;
  evaluated_on: ISODate;
  goal: Goal;
  status: AdjustmentStatus;
  previous_kcal: number;
  new_kcal: number;
  delta_kcal: number;
  previous_week_avg_kg: number | null;
  current_week_avg_kg: number | null;
  observed_rate_pct: number | null;
  reason: string;
  created_at: string;
}

export interface AdjustmentRecord {
  id: number;
  date: ISODate;
  goal: Goal;
  status: AdjustmentStatus;
  previousKcal: number;
  newKcal: number;
  deltaKcal: number;
  previousWeekAvgKg: number | null;
  currentWeekAvgKg: number | null;
  observedRatePct: number | null;
  reason: string;
}

export const mapAdjustment = (r: AdjustmentRow): AdjustmentRecord => ({
  id: r.id,
  date: r.evaluated_on,
  goal: r.goal,
  status: r.status,
  previousKcal: r.previous_kcal,
  newKcal: r.new_kcal,
  deltaKcal: r.delta_kcal,
  previousWeekAvgKg: r.previous_week_avg_kg,
  currentWeekAvgKg: r.current_week_avg_kg,
  observedRatePct: r.observed_rate_pct,
  reason: r.reason,
});
