import { leanMassKg, weightForBmi, bmi as computeBmi } from './anthropometry';
import { addDays, diffInDays, isValidISODate } from './dateUtils';
import type {
  ActivityLevel,
  BiologicalSex,
  BmrFormula,
  EnergyPlan,
  Goal,
  ISODate,
  MacroTargets,
  MetabolicProfile,
  WeeklyAdjustmentResult,
  WeeklyRateRange,
  WeightLog,
} from './types';

/**
 * Motor metabólico 100 % local.
 *
 *  - TMB: Katch-McArdle si hay % graso vigente; si no, Mifflin-St Jeor.
 *  - TDEE: TMB × factor de actividad.
 *  - Meta calórica inicial según objetivo y ritmo semanal deseado.
 *  - Macros por g/kg (proteína y grasa) + carbohidratos como remanente.
 *  - Regulación semanal: compara promedios de 7 días y ajusta ±150 kcal.
 */

export class MetabolismError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'MetabolismError';
  }
}

// ───────────────────────────── Constantes ─────────────────────────────

export const ACTIVITY_FACTORS: Record<ActivityLevel, number> = {
  sedentary: 1.2,
  light: 1.375,
  moderate: 1.55,
  active: 1.725,
  very_active: 1.9,
};

export const ACTIVITY_LABELS: Record<ActivityLevel, string> = {
  sedentary: 'Sedentario (sin ejercicio)',
  light: 'Ligero (1–3 días/semana)',
  moderate: 'Moderado (3–5 días/semana)',
  active: 'Activo (6–7 días/semana)',
  very_active: 'Muy activo (trabajo físico + entrenamiento)',
};

export const GOAL_LABELS: Record<Goal, string> = {
  cut: 'Definición',
  maintain: 'Mantenimiento',
  bulk: 'Volumen',
};

/**
 * Ritmo semanal objetivo en % del peso corporal.
 * Definición: −0.5 % a −1 % (preserva masa magra).
 * Volumen: +0.25 % a +0.5 % (por encima, la ganancia extra es mayoritariamente grasa).
 * Mantenimiento: banda de ±0.25 % para absorber ruido de agua/glucógeno.
 */
export const GOAL_WEEKLY_RATE: Record<Goal, WeeklyRateRange> = {
  cut: { minPct: -1.0, maxPct: -0.5 },
  maintain: { minPct: -0.25, maxPct: 0.25 },
  bulk: { minPct: 0.25, maxPct: 0.5 },
};

/** Energía aproximada por kg de cambio de masa corporal (mezcla tejido graso/magro). */
export const KCAL_PER_KG_BODY_MASS = 7700;
export const WEEKLY_ADJUSTMENT_STEP_KCAL = 150;
/** Días distintos con registro necesarios en cada ventana de 7 días. */
export const MIN_LOGS_PER_WINDOW = 4;
/** Días mínimos entre dos ajustes automáticos. */
export const ADJUSTMENT_COOLDOWN_DAYS = 7;

export const ABSOLUTE_KCAL_FLOOR: Record<BiologicalSex, number> = { male: 1500, female: 1200 };
export const MAX_DEFICIT_FRACTION = 0.25;
export const MAX_SURPLUS_FRACTION = 0.15;
/** Techo de seguridad para el ajuste automático, relativo al TDEE estimado. */
export const MAX_TARGET_TDEE_MULTIPLIER = 1.4;

/** Proteína por kg de masa magra (cuando hay % graso). */
export const PROTEIN_G_PER_KG_LEAN: Record<Goal, number> = { cut: 2.6, maintain: 2.2, bulk: 2.2 };
/** Proteína por kg de peso corporal (o peso ajustado si IMC > 30). */
export const PROTEIN_G_PER_KG_BODY: Record<Goal, number> = { cut: 2.2, maintain: 1.8, bulk: 1.8 };
/** Mínimos a los que se puede recortar la proteína si no caben las calorías. */
export const PROTEIN_MIN_G_PER_KG_LEAN = 2.0;
export const PROTEIN_MIN_G_PER_KG_BODY = 1.6;

export const FAT_G_PER_KG_BODY: Record<Goal, number> = { cut: 0.8, maintain: 0.9, bulk: 1.0 };
export const FAT_MIN_ENERGY_FRACTION = 0.2;
export const FAT_MAX_ENERGY_FRACTION = 0.35;
export const MIN_CARBS_G = 50;

/** IMC a partir del cual se usa peso ajustado para los g/kg. */
export const ADJUSTED_WEIGHT_BMI_THRESHOLD = 30;

const KCAL_PER_G = { protein: 4, carbs: 4, fat: 9 } as const;

// ───────────────────────────── Utilidades ─────────────────────────────

const round = (n: number, decimals = 0): number => {
  const f = 10 ** decimals;
  return Math.round(n * f) / f;
};
const roundTo10 = (n: number): number => Math.round(n / 10) * 10;
const ceilTo10 = (n: number): number => Math.ceil(n / 10) * 10;
const clamp = (n: number, min: number, max: number): number => Math.min(max, Math.max(min, n));

/** Número con coma decimal y signo explícito opcional, para textos en español. */
export function fmtNum(n: number, decimals = 1, signed = false): string {
  const fixed = Math.abs(n).toFixed(decimals).replace('.', ',');
  const sign = n < 0 ? '−' : signed && n > 0 ? '+' : '';
  return `${sign}${fixed}`;
}

function assertRange(value: number, min: number, max: number, field: string): void {
  if (!Number.isFinite(value) || value < min || value > max) {
    throw new MetabolismError(`"${field}" debe estar entre ${min} y ${max} (recibido: ${value}).`);
  }
}

function validateBase(p: { sex: BiologicalSex; age: number; heightCm: number; weightKg: number }): void {
  if (p.sex !== 'male' && p.sex !== 'female') throw new MetabolismError('Sexo biológico inválido.');
  assertRange(p.age, 14, 100, 'edad');
  assertRange(p.heightCm, 100, 250, 'altura (cm)');
  assertRange(p.weightKg, 30, 350, 'peso (kg)');
}

function hasValidBodyFat(bf: number | null | undefined): bf is number {
  return typeof bf === 'number' && Number.isFinite(bf) && bf > 2 && bf < 70;
}

// ───────────────────────────── TMB / TDEE ─────────────────────────────

/** Mifflin-St Jeor (1990): 10·kg + 6.25·cm − 5·edad + 5 (H) / −161 (M). */
export function mifflinStJeor(p: {
  sex: BiologicalSex;
  age: number;
  heightCm: number;
  weightKg: number;
}): number {
  validateBase(p);
  const base = 10 * p.weightKg + 6.25 * p.heightCm - 5 * p.age;
  return round(base + (p.sex === 'male' ? 5 : -161), 1);
}

/** Katch-McArdle: 370 + 21.6 · masa libre de grasa (kg). */
export function katchMcArdle(leanMassKgValue: number): number {
  assertRange(leanMassKgValue, 15, 200, 'masa magra (kg)');
  return round(370 + 21.6 * leanMassKgValue, 1);
}

export function calculateBMR(profile: MetabolicProfile): { bmr: number; formula: BmrFormula } {
  validateBase(profile);
  if (hasValidBodyFat(profile.bodyFatPct)) {
    const lbm = leanMassKg(profile.weightKg, profile.bodyFatPct);
    return { bmr: katchMcArdle(lbm), formula: 'katch_mcardle' };
  }
  return { bmr: mifflinStJeor(profile), formula: 'mifflin_st_jeor' };
}

export function calculateTDEE(bmr: number, activityLevel: ActivityLevel): number {
  const factor = ACTIVITY_FACTORS[activityLevel];
  if (factor === undefined) throw new MetabolismError(`Nivel de actividad inválido: ${activityLevel}`);
  assertRange(bmr, 500, 5000, 'TMB');
  return round(bmr * factor);
}

/** Mínimo calórico de seguridad: el mayor entre el suelo absoluto por sexo y la TMB. */
export function calorieFloor(sex: BiologicalSex, bmr: number): number {
  return ceilTo10(Math.max(ABSOLUTE_KCAL_FLOOR[sex], bmr));
}

export function calorieCeiling(tdee: number): number {
  return roundTo10(tdee * MAX_TARGET_TDEE_MULTIPLIER);
}

// ─────────────────────── Meta calórica inicial ───────────────────────

export interface InitialTargetResult {
  targetKcal: number;
  dailyDeltaKcal: number;
  floor: number;
  notes: string[];
}

export function initialCalorieTarget(params: {
  tdee: number;
  bmr: number;
  goal: Goal;
  weightKg: number;
  sex: BiologicalSex;
}): InitialTargetResult {
  const { tdee, bmr, goal, weightKg, sex } = params;
  const range = GOAL_WEEKLY_RATE[goal];
  const midRatePct = (range.minPct + range.maxPct) / 2;
  const floor = calorieFloor(sex, bmr);
  const notes: string[] = [];

  let delta = 0;
  if (goal !== 'maintain') {
    // kg/semana deseados → kcal/día
    delta = (weightKg * (midRatePct / 100) * KCAL_PER_KG_BODY_MASS) / 7;
    if (goal === 'cut') {
      const maxDeficit = tdee * MAX_DEFICIT_FRACTION;
      if (-delta > maxDeficit) {
        delta = -maxDeficit;
        notes.push(`El déficit se limitó al ${MAX_DEFICIT_FRACTION * 100} % de tu gasto diario.`);
      }
    } else {
      const maxSurplus = tdee * MAX_SURPLUS_FRACTION;
      if (delta > maxSurplus) {
        delta = maxSurplus;
        notes.push(`El superávit se limitó al ${MAX_SURPLUS_FRACTION * 100} % de tu gasto diario.`);
      }
    }
  }

  let target = roundTo10(tdee + delta);
  if (target < floor) {
    notes.push(
      `La meta se elevó a ${floor} kcal, el mínimo seguro para ti (no comer por debajo de tu TMB ni de ${ABSOLUTE_KCAL_FLOOR[sex]} kcal). ` +
        'Para un déficit mayor, aumenta tu actividad diaria en lugar de recortar más comida.',
    );
    target = floor;
  }
  return { targetKcal: target, dailyDeltaKcal: round(target - tdee), floor, notes };
}

// ───────────────────────────── Macronutrientes ─────────────────────────────

export interface MacroInput {
  targetKcal: number;
  weightKg: number;
  heightCm: number;
  goal: Goal;
  bodyFatPct?: number | null;
}

/**
 * Peso de referencia para g/kg. Con IMC > 30 y sin % graso se usa el peso
 * ajustado clásico: ideal (IMC 25) + 0.4 × (actual − ideal), para no
 * sobreestimar proteína y grasa en personas con mucha masa grasa.
 */
export function referenceBodyWeight(weightKg: number, heightCm: number): {
  kg: number;
  basis: 'body_weight' | 'adjusted_body_weight';
} {
  if (computeBmi(weightKg, heightCm) > ADJUSTED_WEIGHT_BMI_THRESHOLD) {
    const ideal = weightForBmi(25, heightCm);
    return { kg: ideal + 0.4 * (weightKg - ideal), basis: 'adjusted_body_weight' };
  }
  return { kg: weightKg, basis: 'body_weight' };
}

export function calculateMacros(input: MacroInput): MacroTargets {
  const { targetKcal, weightKg, heightCm, goal, bodyFatPct } = input;
  assertRange(targetKcal, 800, 8000, 'calorías objetivo');
  assertRange(weightKg, 30, 350, 'peso (kg)');
  const warnings: string[] = [];

  const bodyRef = referenceBodyWeight(weightKg, heightCm);

  // 1) Proteína
  let proteinBasis: MacroTargets['referenceBasis'];
  let proteinRefKg: number;
  let proteinG: number;
  let proteinMinG: number;
  if (hasValidBodyFat(bodyFatPct)) {
    proteinBasis = 'lean_mass';
    proteinRefKg = leanMassKg(weightKg, bodyFatPct);
    proteinG = proteinRefKg * PROTEIN_G_PER_KG_LEAN[goal];
    proteinMinG = proteinRefKg * PROTEIN_MIN_G_PER_KG_LEAN;
  } else {
    proteinBasis = bodyRef.basis;
    proteinRefKg = bodyRef.kg;
    proteinG = proteinRefKg * PROTEIN_G_PER_KG_BODY[goal];
    proteinMinG = proteinRefKg * PROTEIN_MIN_G_PER_KG_BODY;
  }

  // 2) Grasa: g/kg acotado al 20–35 % de la energía
  const fatMinG = (targetKcal * FAT_MIN_ENERGY_FRACTION) / KCAL_PER_G.fat;
  const fatMaxG = (targetKcal * FAT_MAX_ENERGY_FRACTION) / KCAL_PER_G.fat;
  let fatG = clamp(bodyRef.kg * FAT_G_PER_KG_BODY[goal], fatMinG, fatMaxG);

  // 3) Carbohidratos = remanente; si no alcanza el mínimo, recortar grasa y luego proteína
  const carbsFrom = (p: number, f: number): number =>
    (targetKcal - p * KCAL_PER_G.protein - f * KCAL_PER_G.fat) / KCAL_PER_G.carbs;

  let carbsG = carbsFrom(proteinG, fatG);
  if (carbsG < MIN_CARBS_G && fatG > fatMinG) {
    fatG = fatMinG;
    carbsG = carbsFrom(proteinG, fatG);
    warnings.push(
      `La grasa se ajustó al ${FAT_MIN_ENERGY_FRACTION * 100} % de las calorías para dejar espacio a los carbohidratos.`,
    );
  }
  if (carbsG < MIN_CARBS_G) {
    const neededKcal = (MIN_CARBS_G - carbsG) * KCAL_PER_G.carbs;
    proteinG = Math.max(proteinMinG, proteinG - neededKcal / KCAL_PER_G.protein);
    carbsG = carbsFrom(proteinG, fatG);
    warnings.push('Las calorías son ajustadas: la proteína se redujo a su mínimo recomendado.');
  }
  if (carbsG < MIN_CARBS_G) {
    warnings.push(
      `Con ${targetKcal} kcal solo caben ${Math.max(0, Math.round(carbsG))} g de carbohidratos. ` +
        'Considera una meta calórica algo mayor o más actividad física.',
    );
    carbsG = Math.max(0, carbsG);
  }

  // 4) Redondeo a gramos enteros y reparto real
  const p = Math.round(proteinG);
  const f = Math.round(fatG);
  const c = Math.round(carbsG);
  const kcal = p * KCAL_PER_G.protein + c * KCAL_PER_G.carbs + f * KCAL_PER_G.fat;
  const pct = (g: number, k: number): number => (kcal > 0 ? round(((g * k) / kcal) * 100, 1) : 0);

  return {
    kcal,
    proteinG: p,
    carbsG: c,
    fatG: f,
    proteinPct: pct(p, KCAL_PER_G.protein),
    carbsPct: pct(c, KCAL_PER_G.carbs),
    fatPct: pct(f, KCAL_PER_G.fat),
    referenceBasis: proteinBasis,
    referenceKg: round(proteinRefKg, 1),
    warnings,
  };
}

// ───────────────────────────── Plan completo ─────────────────────────────

/**
 * Calcula el plan energético completo. Si `currentTargetKcal` viene informado
 * (meta ya ajustada por la regulación semanal), se respeta en lugar de la
 * meta inicial teórica.
 */
export function computeEnergyPlan(
  profile: MetabolicProfile,
  options: { currentTargetKcal?: number | null } = {},
): EnergyPlan {
  const { bmr, formula } = calculateBMR(profile);
  const tdee = calculateTDEE(bmr, profile.activityLevel);
  const initial = initialCalorieTarget({
    tdee,
    bmr,
    goal: profile.goal,
    weightKg: profile.weightKg,
    sex: profile.sex,
  });
  const floor = initial.floor;
  const targetKcal =
    options.currentTargetKcal != null
      ? clamp(roundTo10(options.currentTargetKcal), floor, calorieCeiling(tdee))
      : initial.targetKcal;

  const macros = calculateMacros({
    targetKcal,
    weightKg: profile.weightKg,
    heightCm: profile.heightCm,
    goal: profile.goal,
    bodyFatPct: profile.bodyFatPct ?? null,
  });

  const explanation: string[] = [
    formula === 'katch_mcardle'
      ? `TMB ${Math.round(bmr)} kcal (Katch-McArdle, usando tu masa magra de ${fmtNum(leanMassKg(profile.weightKg, profile.bodyFatPct as number))} kg).`
      : `TMB ${Math.round(bmr)} kcal (Mifflin-St Jeor). Registra tu % graso para usar Katch-McArdle, más preciso.`,
    `Gasto diario total (TDEE) ${tdee} kcal: TMB × ${String(ACTIVITY_FACTORS[profile.activityLevel]).replace('.', ',')} por nivel ${ACTIVITY_LABELS[profile.activityLevel].toLowerCase()}.`,
  ];
  const range = GOAL_WEEKLY_RATE[profile.goal];
  if (profile.goal === 'maintain') {
    explanation.push(`Objetivo ${GOAL_LABELS.maintain}: comer cerca de tu TDEE (${targetKcal} kcal).`);
  } else {
    const delta = targetKcal - tdee;
    explanation.push(
      `Objetivo ${GOAL_LABELS[profile.goal]}: ${targetKcal} kcal/día (${fmtNum(delta, 0, true)} kcal frente al TDEE), ` +
        `para un ritmo de ${fmtNum(range.minPct, 2, true)} % a ${fmtNum(range.maxPct, 2, true)} % de tu peso por semana.`,
    );
  }
  if (options.currentTargetKcal == null) explanation.push(...initial.notes);
  if (profile.age < 18) {
    explanation.push('Las fórmulas están validadas en adultos; en menores de 18 años los resultados son orientativos.');
  }

  return {
    bmr,
    bmrFormula: formula,
    tdee,
    targetKcal,
    calorieFloor: floor,
    macros,
    weeklyRateTarget: range,
    explanation,
  };
}

// ─────────────────── Regulación semanal dinámica ───────────────────

export interface WeeklyAdjustmentInput {
  logs: readonly WeightLog[];
  goal: Goal;
  currentTargetKcal: number;
  /** Último día (inclusive) de la ventana actual; normalmente hoy. */
  referenceDate: ISODate;
  tdee: number;
  calorieFloor: number;
  /** Fecha en que empezó el objetivo actual: no se ajusta hasta tener 2 semanas completas. */
  goalStartDate?: ISODate | null;
  lastAdjustmentDate?: ISODate | null;
  rateRange?: WeeklyRateRange;
  stepKcal?: number;
}

/** Promedio diario (si hay varios registros en un día) y luego promedio de la ventana. */
function windowAverage(
  logs: readonly WeightLog[],
  from: ISODate,
  to: ISODate,
): { avg: number | null; days: number } {
  const byDay = new Map<ISODate, { sum: number; n: number }>();
  for (const log of logs) {
    if (!isValidISODate(log.date) || !Number.isFinite(log.weightKg) || log.weightKg <= 0) continue;
    if (log.date < from || log.date > to) continue; // YYYY-MM-DD es ordenable lexicográficamente
    const entry = byDay.get(log.date) ?? { sum: 0, n: 0 };
    entry.sum += log.weightKg;
    entry.n += 1;
    byDay.set(log.date, entry);
  }
  if (byDay.size === 0) return { avg: null, days: 0 };
  let total = 0;
  for (const { sum, n } of byDay.values()) total += sum / n;
  return { avg: total / byDay.size, days: byDay.size };
}

function describeDeviation(goal: Goal, direction: 'below' | 'above', changeKg: number): string {
  if (goal === 'cut') {
    if (direction === 'above') {
      return changeKg >= 0
        ? 'No estás perdiendo peso'
        : 'Estás perdiendo peso más lento de lo previsto';
    }
    return 'Estás perdiendo peso más rápido de lo recomendado, lo que aumenta el riesgo de perder masa muscular y energía';
  }
  if (goal === 'bulk') {
    if (direction === 'below') {
      return changeKg <= 0 ? 'No estás ganando peso' : 'Estás ganando peso más lento de lo previsto';
    }
    return 'Estás ganando peso más rápido de lo necesario; ese exceso suele acumularse como grasa';
  }
  return direction === 'above' ? 'Tu peso está subiendo' : 'Tu peso está bajando';
}

export function evaluateWeeklyAdjustment(input: WeeklyAdjustmentInput): WeeklyAdjustmentResult {
  const {
    logs,
    goal,
    currentTargetKcal,
    referenceDate,
    tdee,
    calorieFloor: floor,
    goalStartDate,
    lastAdjustmentDate,
  } = input;
  const range = input.rateRange ?? GOAL_WEEKLY_RATE[goal];
  const step = input.stepKcal ?? WEEKLY_ADJUSTMENT_STEP_KCAL;
  if (!isValidISODate(referenceDate)) throw new MetabolismError(`Fecha de referencia inválida: ${referenceDate}`);
  if (range.minPct >= range.maxPct) throw new MetabolismError('El rango semanal es inválido (min ≥ max).');

  const currentWindow = { from: addDays(referenceDate, -6), to: referenceDate };
  const previousWindow = { from: addDays(referenceDate, -13), to: addDays(referenceDate, -7) };
  const curr = windowAverage(logs, currentWindow.from, currentWindow.to);
  const prev = windowAverage(logs, previousWindow.from, previousWindow.to);

  const base: Omit<WeeklyAdjustmentResult, 'status' | 'reason'> = {
    adjusted: false,
    previousTargetKcal: currentTargetKcal,
    newTargetKcal: currentTargetKcal,
    deltaKcal: 0,
    previousWeekAvgKg: prev.avg != null ? round(prev.avg, 2) : null,
    currentWeekAvgKg: curr.avg != null ? round(curr.avg, 2) : null,
    observedRatePct: null,
    observedChangeKg: null,
    targetRange: range,
    expectedChangeKg: null,
    previousWindow: { ...previousWindow, logs: prev.days },
    currentWindow: { ...currentWindow, logs: curr.days },
  };

  if (lastAdjustmentDate && diffInDays(lastAdjustmentDate, referenceDate) < ADJUSTMENT_COOLDOWN_DAYS) {
    const wait = ADJUSTMENT_COOLDOWN_DAYS - diffInDays(lastAdjustmentDate, referenceDate);
    return {
      ...base,
      status: 'cooldown',
      reason: `Tu meta se ajustó hace menos de una semana. Damos tiempo a que el cambio haga efecto: próxima revisión en ${wait} día(s).`,
    };
  }

  if (goalStartDate && previousWindow.from < goalStartDate) {
    const wait = diffInDays(previousWindow.from, goalStartDate);
    return {
      ...base,
      status: 'goal_too_recent',
      reason:
        'Necesitamos dos semanas completas con tu objetivo actual para comparar promedios ' +
        '(la primera semana suele variar por agua y glucógeno). ' +
        `Podremos evaluar tu progreso en ${wait} día(s).`,
    };
  }

  if (prev.avg == null || curr.avg == null || prev.days < MIN_LOGS_PER_WINDOW || curr.days < MIN_LOGS_PER_WINDOW) {
    return {
      ...base,
      status: 'insufficient_data',
      reason:
        `Para un ajuste fiable necesitamos al menos ${MIN_LOGS_PER_WINDOW} pesajes en cada una de las dos últimas semanas ` +
        `(semana anterior: ${prev.days}, esta semana: ${curr.days}). Pésate por la mañana, en ayunas y después de ir al baño.`,
    };
  }

  const changeKg = curr.avg - prev.avg;
  const ratePct = (changeKg / prev.avg) * 100;
  const expectedChangeKg = {
    min: round((curr.avg * range.minPct) / 100, 2),
    max: round((curr.avg * range.maxPct) / 100, 2),
  };
  const measured = {
    ...base,
    observedRatePct: round(ratePct, 2),
    observedChangeKg: round(changeKg, 2),
    expectedChangeKg,
  };

  const summary =
    `Tu peso promedio pasó de ${fmtNum(prev.avg)} kg a ${fmtNum(curr.avg)} kg ` +
    `(${fmtNum(changeKg, 2, true)} kg, ${fmtNum(ratePct, 2, true)} % semanal). ` +
    `Para ${GOAL_LABELS[goal].toLowerCase()} buscamos entre ${fmtNum(range.minPct, 2, true)} % y ${fmtNum(range.maxPct, 2, true)} % por semana ` +
    `(${fmtNum(expectedChangeKg.min, 2, true)} a ${fmtNum(expectedChangeKg.max, 2, true)} kg).`;

  // Comparación con tolerancia mínima para evitar falsos positivos por redondeo.
  const EPS = 1e-9;
  const direction: 'below' | 'above' | null =
    ratePct < range.minPct - EPS ? 'below' : ratePct > range.maxPct + EPS ? 'above' : null;

  if (direction === null) {
    return {
      ...measured,
      status: 'on_track',
      reason: `${summary} Vas dentro del ritmo objetivo: mantenemos ${currentTargetKcal} kcal/día.`,
    };
  }

  const rawDelta = direction === 'below' ? step : -step;
  const ceiling = calorieCeiling(tdee);
  const newTarget = clamp(currentTargetKcal + rawDelta, floor, Math.max(ceiling, floor));
  const appliedDelta = newTarget - currentTargetKcal;
  const status = direction === 'below' ? 'below_range' : 'above_range';
  const deviation = describeDeviation(goal, direction, changeKg);

  if (appliedDelta === 0) {
    const limitMsg =
      rawDelta < 0
        ? `Ya estás en tu mínimo seguro de ${floor} kcal, así que no bajamos más. ` +
          'Para avanzar, aumenta tu actividad diaria (pasos, entrenamiento) y revisa que registres todo lo que comes, incluidos aceites y bebidas.'
        : `Ya estás en el máximo automático de ${ceiling} kcal. Revisa que tus registros de peso y comida sean consistentes antes de subir más.`;
    return { ...measured, status, reason: `${summary} ${deviation}. ${limitMsg}` };
  }

  const verb = appliedDelta > 0 ? 'subimos' : 'bajamos';
  const partial =
    Math.abs(appliedDelta) < step
      ? ` (el ajuste se limitó a ${Math.abs(appliedDelta)} kcal por tu ${appliedDelta < 0 ? 'mínimo seguro' : 'máximo automático'})`
      : '';
  return {
    ...measured,
    status,
    adjusted: true,
    newTargetKcal: newTarget,
    deltaKcal: appliedDelta,
    reason:
      `${summary} ${deviation}, así que ${verb} tu meta ${Math.abs(appliedDelta)} kcal${partial}: ` +
      `de ${currentTargetKcal} a ${newTarget} kcal/día.`,
  };
}
