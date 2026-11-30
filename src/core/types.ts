/**
 * Tipos de dominio compartidos por los motores de cálculo.
 * Este módulo no depende de React Native ni de SQLite: es TypeScript puro
 * y se puede probar en Node sin emulador.
 */

export type BiologicalSex = 'male' | 'female';

export type ActivityLevel =
  | 'sedentary' // Trabajo de escritorio, sin ejercicio
  | 'light' // Ejercicio ligero 1–3 días/semana
  | 'moderate' // Ejercicio moderado 3–5 días/semana
  | 'active' // Ejercicio intenso 6–7 días/semana
  | 'very_active'; // Trabajo físico + entrenamiento intenso diario

export type Goal = 'cut' | 'maintain' | 'bulk';

/** Fecha de calendario en formato ISO `YYYY-MM-DD` (sin hora ni zona). */
export type ISODate = string;

export interface WeightLog {
  date: ISODate;
  weightKg: number;
}

/** Datos mínimos para calcular el gasto energético. */
export interface MetabolicProfile {
  sex: BiologicalSex;
  age: number;
  heightCm: number;
  weightKg: number;
  activityLevel: ActivityLevel;
  goal: Goal;
  /** % de grasa corporal vigente (si existe se usa Katch-McArdle). */
  bodyFatPct?: number | null;
}

export type BmrFormula = 'katch_mcardle' | 'mifflin_st_jeor';

/** Rango cerrado de % de peso corporal por semana (negativo = pérdida). */
export interface WeeklyRateRange {
  minPct: number;
  maxPct: number;
}

export interface MacroTargets {
  kcal: number;
  proteinG: number;
  carbsG: number;
  fatG: number;
  /** Reparto energético real tras redondear gramos (suma ≈ 100). */
  proteinPct: number;
  carbsPct: number;
  fatPct: number;
  /** Peso usado como referencia para g/kg (puede ser masa magra o peso ajustado). */
  referenceBasis: 'lean_mass' | 'body_weight' | 'adjusted_body_weight';
  referenceKg: number;
  warnings: string[];
}

export interface EnergyPlan {
  bmr: number;
  bmrFormula: BmrFormula;
  tdee: number;
  targetKcal: number;
  calorieFloor: number;
  macros: MacroTargets;
  weeklyRateTarget: WeeklyRateRange;
  explanation: string[];
}

export type AdjustmentStatus =
  | 'on_track'
  /** Cambio semanal por debajo del rango (p. ej. pérdida demasiado rápida en definición). → +kcal */
  | 'below_range'
  /** Cambio semanal por encima del rango (p. ej. ganancia demasiado rápida en volumen). → −kcal */
  | 'above_range'
  | 'insufficient_data'
  | 'cooldown'
  | 'goal_too_recent';

export interface WeeklyAdjustmentResult {
  status: AdjustmentStatus;
  /** true si `newTargetKcal` difiere de la meta actual. */
  adjusted: boolean;
  previousTargetKcal: number;
  newTargetKcal: number;
  deltaKcal: number;
  previousWeekAvgKg: number | null;
  currentWeekAvgKg: number | null;
  /** Cambio semanal observado en % del peso (negativo = pérdida). */
  observedRatePct: number | null;
  observedChangeKg: number | null;
  targetRange: WeeklyRateRange;
  /** Rango esperado en kg para la próxima semana según el peso actual. */
  expectedChangeKg: { min: number; max: number } | null;
  previousWindow: { from: ISODate; to: ISODate; logs: number };
  currentWindow: { from: ISODate; to: ISODate; logs: number };
  /** Explicación lista para mostrar al usuario (español). */
  reason: string;
}

// ───────────────────────── Composición corporal ─────────────────────────

export type BodyFatMethod = 'photo' | 'visual_reference' | 'navy' | 'known_value';

export type KnownBodyFatSource =
  | 'dexa'
  | 'bod_pod'
  | 'hydrostatic'
  | 'caliper'
  | 'bioimpedance_scale'
  | 'other';

export interface BodyFatEstimate {
  method: BodyFatMethod;
  /** Estimación central en %. */
  bodyFatPct: number;
  /** Límite inferior del rango mostrado al usuario. */
  lowPct: number;
  /** Límite superior del rango mostrado al usuario. */
  highPct: number;
  /** Incertidumbre ≈ 1 desviación estándar, en puntos porcentuales. */
  uncertaintyPct: number;
  /** Detalle opcional del origen (p. ej. id de silueta o fuente conocida). */
  detail?: string;
}

export interface BodyComposition {
  weightKg: number;
  bodyFatPct: number;
  fatMassKg: number;
  leanMassKg: number;
  /** Rango de masa magra derivado del rango de % graso. */
  leanMassRangeKg: { min: number; max: number };
}
