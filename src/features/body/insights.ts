/**
 * Interpretación de la composición corporal y recomendaciones.
 *
 * Referencias: categorías de % graso del American Council on Exercise (ACE);
 * IMC de la OMS; índice cintura/altura (Ashwell, 0,5 como umbral de riesgo);
 * ecuación de Deurenberg (1991) para estimar % graso con IMC, edad y sexo
 * cuando no hay otra medición (error típico ≈ ±4–5 puntos).
 */
import { BODY_FAT_PLAUSIBLE_RANGE, bmi as computeBmi, weightForBmi } from '../../core/anthropometry';
import { GOAL_WEEKLY_RATE } from '../../core/metabolism';
import type { BiologicalSex, Goal } from '../../core/types';

export type Tone = 'accent' | 'sun' | 'coral' | 'sky' | 'violet';

export interface Band {
  label: string;
  tone: Tone;
  description: string;
}

const round1 = (n: number) => Math.round(n * 10) / 10;
/** Número con coma decimal para los textos. */
const es1 = (n: number) => String(round1(n)).replace('.', ',');
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Error típico de la estimación por IMC (puntos de %). */
export const BMI_ESTIMATE_UNCERTAINTY = 5;

/** % graso estimado con IMC, edad y sexo (Deurenberg et al., 1991). */
export function deurenbergBodyFat(bmiValue: number, age: number, sex: BiologicalSex): number {
  const pct = 1.2 * bmiValue + 0.23 * age - 10.8 * (sex === 'male' ? 1 : 0) - 5.4;
  const { min, max } = BODY_FAT_PLAUSIBLE_RANGE[sex];
  return round1(clamp(pct, min + 1, max - 1));
}

export function bmiEstimate(p: { sex: BiologicalSex; age: number; heightCm: number; weightKg: number }) {
  const pct = deurenbergBodyFat(computeBmi(p.weightKg, p.heightCm), p.age, p.sex);
  const { min, max } = BODY_FAT_PLAUSIBLE_RANGE[p.sex];
  return {
    method: 'bmi_estimate' as const,
    bodyFatPct: pct,
    lowPct: round1(Math.max(min, pct - BMI_ESTIMATE_UNCERTAINTY)),
    highPct: round1(Math.min(max, pct + BMI_ESTIMATE_UNCERTAINTY)),
    uncertaintyPct: BMI_ESTIMATE_UNCERTAINTY,
  };
}

// ───────────────────────────── Categorías ─────────────────────────────

/** Límites superiores de cada categoría ACE. */
const BF_BANDS: Record<BiologicalSex, readonly [number, Band][]> = {
  male: [
    [6, { label: 'Esencial', tone: 'coral', description: 'Muy por debajo de lo saludable a largo plazo.' }],
    [14, { label: 'Atlético', tone: 'sky', description: 'Muy definido, típico de deportistas.' }],
    [18, { label: 'En forma', tone: 'accent', description: 'Saludable y con buena definición.' }],
    [25, { label: 'Promedio', tone: 'sun', description: 'Dentro de lo común; hay margen para mejorar.' }],
    [Infinity, { label: 'Elevado', tone: 'coral', description: 'Reducir grasa mejoraría tu salud metabólica.' }],
  ],
  female: [
    [14, { label: 'Esencial', tone: 'coral', description: 'Muy por debajo de lo saludable a largo plazo.' }],
    [21, { label: 'Atlético', tone: 'sky', description: 'Muy definido, típico de deportistas.' }],
    [25, { label: 'En forma', tone: 'accent', description: 'Saludable y con buena definición.' }],
    [32, { label: 'Promedio', tone: 'sun', description: 'Dentro de lo común; hay margen para mejorar.' }],
    [Infinity, { label: 'Elevado', tone: 'coral', description: 'Reducir grasa mejoraría tu salud metabólica.' }],
  ],
};

export function bodyFatBand(pct: number, sex: BiologicalSex): Band {
  return BF_BANDS[sex].find(([upper]) => pct < upper)![1];
}

/** Segmentos para dibujar la escala de % graso (de 0 a `max`). */
export function bodyFatScale(sex: BiologicalSex): { from: number; to: number; band: Band }[] {
  const max = sex === 'male' ? 35 : 45;
  let from = sex === 'male' ? 3 : 10;
  return BF_BANDS[sex].map(([upper, band]) => {
    const seg = { from, to: Math.min(upper, max), band };
    from = seg.to;
    return seg;
  });
}

export function bmiBand(value: number): Band {
  if (value < 18.5) return { label: 'Bajo peso', tone: 'sky', description: 'Por debajo del rango saludable.' };
  if (value < 25) return { label: 'Normal', tone: 'accent', description: 'Rango saludable según la OMS.' };
  if (value < 30) return { label: 'Sobrepeso', tone: 'sun', description: 'Si tienes mucho músculo, el IMC lo sobreestima.' };
  return { label: 'Obesidad', tone: 'coral', description: 'Reducir peso disminuye riesgos de salud.' };
}

export function waistToHeightBand(ratio: number): Band {
  if (ratio < 0.4) return { label: 'Muy bajo', tone: 'sky', description: 'Cintura muy delgada para tu altura.' };
  if (ratio < 0.5) return { label: 'Saludable', tone: 'accent', description: 'Tu cintura es menos de la mitad de tu altura.' };
  if (ratio < 0.6) return { label: 'Riesgo aumentado', tone: 'sun', description: 'Grasa abdominal por encima de lo ideal.' };
  return { label: 'Riesgo alto', tone: 'coral', description: 'Prioriza reducir la cintura.' };
}

// ───────────────────────────── Recomendaciones ─────────────────────────────

/** Rango de % graso saludable y "en forma" recomendado como meta. */
export const TARGET_BODY_FAT: Record<BiologicalSex, { low: number; high: number }> = {
  male: { low: 12, high: 17 },
  female: { low: 20, high: 26 },
};

export interface Recommendation {
  goal: Goal;
  title: string;
  reason: string;
  /** Rango de peso objetivo (kg). */
  targetWeight: { min: number; max: number };
  /** Semanas aproximadas hasta el rango (null si ya estás en él). */
  weeks: { min: number; max: number } | null;
  /** Cambio de peso total aproximado hasta el rango (kg, negativo = bajar). */
  deltaKg: number;
  tips: string[];
}

const TIPS: Record<Goal, string[]> = {
  cut: [
    'Mantén un déficit moderado: bajar 0,5–1 % de tu peso por semana conserva el músculo.',
    'Come proteína en cada comida y entrena fuerza 3 veces por semana.',
    'Llena el plato de verduras y elige preparaciones a la plancha, al horno o al vapor.',
  ],
  maintain: [
    'Come en tu mantenimiento y entrena fuerza: puedes ganar músculo y perder grasa a la vez (recomposición).',
    'Mide tu progreso con la cintura y las fotos, no solo con la báscula.',
    'Prioriza dormir 7–9 horas y caminar a diario.',
  ],
  bulk: [
    'Sube despacio: +0,25–0,5 % de tu peso por semana para que sea sobre todo músculo.',
    'Entrena fuerza con progresión (más peso o repeticiones cada semana).',
    'Agrega calorías fáciles: avena, arroz, maní, batidos con leche y fruta.',
  ],
};

export function recommend(p: { sex: BiologicalSex; heightCm: number; weightKg: number; bodyFatPct: number }): Recommendation {
  const bmiValue = computeBmi(p.weightKg, p.heightCm);
  const target = TARGET_BODY_FAT[p.sex];
  const lean = p.weightKg * (1 - p.bodyFatPct / 100);
  // Peso al que llegarías con tu masa magra actual en el rango de % graso meta.
  let min = lean / (1 - target.low / 100);
  let max = lean / (1 - target.high / 100);
  // Nunca recomendamos un peso con IMC < 18,5.
  const floor = weightForBmi(18.5, p.heightCm);
  min = Math.max(min, floor);
  max = Math.max(max, floor + 1);

  let goal: Goal;
  let title: string;
  let reason: string;
  if (bmiValue < 18.5) {
    goal = 'bulk';
    title = 'Ganar peso (volumen)';
    reason = `Tu IMC (${es1(bmiValue)}) está por debajo de lo saludable. Ganar masa muscular con un superávit moderado es lo prioritario.`;
  } else if (p.bodyFatPct > target.high + 3) {
    goal = 'cut';
    title = 'Bajar grasa (definición)';
    reason = `Tu % graso (${es1(p.bodyFatPct)} %) está por encima del rango recomendado (${target.low}–${target.high} %). Un déficit moderado te acercará a él sin perder músculo.`;
  } else if (p.bodyFatPct < target.low - 1) {
    goal = 'bulk';
    title = 'Ganar músculo (volumen)';
    reason = `Ya estás muy definido (${es1(p.bodyFatPct)} %). Un superávit pequeño te permitirá ganar músculo con poca grasa.`;
  } else {
    goal = 'maintain';
    title = 'Mantener y recomponer';
    reason = `Estás en un rango saludable (${es1(p.bodyFatPct)} %). Comer en mantenimiento y entrenar fuerza mejora tu composición sin dietas extremas.`;
  }

  const targetKg = goal === 'cut' ? max : goal === 'bulk' ? Math.max(min, p.weightKg * 1.05) : p.weightKg;
  const deltaKg = round1(targetKg - p.weightKg);
  let weeks: Recommendation['weeks'] = null;
  if (Math.abs(deltaKg) >= 0.5 && goal !== 'maintain') {
    const rate = GOAL_WEEKLY_RATE[goal];
    const fast = Math.abs((rate.minPct / 100) * p.weightKg);
    const slow = Math.abs((rate.maxPct / 100) * p.weightKg);
    const a = Math.abs(deltaKg) / Math.max(fast, slow);
    const b = Math.abs(deltaKg) / Math.min(fast, slow);
    weeks = { min: Math.max(1, Math.round(a)), max: Math.max(1, Math.round(b)) };
  }

  return {
    goal,
    title,
    reason,
    targetWeight: { min: round1(min), max: round1(max) },
    weeks,
    deltaKg,
    tips: TIPS[goal],
  };
}
