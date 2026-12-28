import { readScan } from '../core/scan';
import { isValidISODate } from '../core/dateUtils';

/**
 * Equivalente a las restricciones CHECK del esquema SQLite original.
 * Se aplican al escribir desde los repositorios y al restaurar respaldos.
 */

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'ValidationError';
  }
}

type Row = Record<string, unknown>;

const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const inRange = (v: unknown, min: number, max: number) => isNum(v) && v >= min && v <= max;
const isDate = (v: unknown) => typeof v === 'string' && isValidISODate(v);
const oneOf = (v: unknown, values: readonly string[]) => typeof v === 'string' && values.includes(v);
const isBool01 = (v: unknown) => v === 0 || v === 1;
const optNum = (v: unknown, min: number, max: number) => v === null || v === undefined || inRange(v, min, max);

function check(ok: boolean, message: string): void {
  if (!ok) throw new ValidationError(message);
}

export function validateProfileRow(r: Row): void {
  check(r.focus == null || oneOf(r.focus, ['strength', 'agility', 'energy']), 'Meta de entrenamiento inválida.');
  check(r.id === 1, 'El perfil debe tener id = 1.');
  check(oneOf(r.sex, ['male', 'female']), 'Sexo inválido.');
  check(isDate(r.birth_date), 'Fecha de nacimiento inválida.');
  check(inRange(r.height_cm, 100, 250), 'La altura debe estar entre 100 y 250 cm.');
  check(oneOf(r.activity_level, ['sedentary', 'light', 'moderate', 'active', 'very_active']), 'Nivel de actividad inválido.');
  check(oneOf(r.goal, ['cut', 'maintain', 'bulk']), 'Objetivo inválido.');
  check(isDate(r.goal_started_on), 'Fecha de inicio del objetivo inválida.');
  check(optNum(r.target_kcal, 800, 8000), 'La meta calórica debe estar entre 800 y 8000 kcal.');
  check(isBool01(r.auto_adjust) && isBool01(r.onboarding_done), 'Valores booleanos inválidos en el perfil.');
}

export function validateWeightRow(r: Row): void {
  check(isDate(r.logged_on), 'Fecha de pesaje inválida.');
  check(inRange(r.weight_kg, 20, 400), 'El peso debe estar entre 20 y 400 kg.');
}

export function validateFoodRow(r: Row): void {
  check(typeof r.name === 'string' && r.name.trim() !== '', 'El alimento necesita un nombre.');
  check(oneOf(r.source, ['seed', 'open_food_facts', 'user']), 'Origen de alimento inválido.');
  check(inRange(r.kcal_100g, 0, 900), 'Las calorías por 100 g deben estar entre 0 y 900.');
  for (const k of ['protein_100g', 'carbs_100g', 'fat_100g'] as const) {
    check(inRange(r[k], 0, 100), 'Los macros por 100 g deben estar entre 0 y 100 g.');
  }
  check(optNum(r.fiber_100g, 0, 100), 'La fibra por 100 g debe estar entre 0 y 100 g.');
  check(isNum(r.default_serving_g) && r.default_serving_g > 0, 'La porción por defecto debe ser mayor que 0.');
  check(typeof r.portions_json === 'string', 'Porciones inválidas.');
}

export function validateWaterRow(r: Row): void {
  check(isDate(r.logged_on), 'Fecha inválida.');
  check(isNum(r.ml) && Number.isInteger(r.ml) && inRange(r.ml, 1, 5000), 'Introduce entre 1 y 5000 ml por registro.');
}

export function validateMealRow(r: Row): void {
  check(isDate(r.eaten_on), 'Fecha de comida inválida.');
  check(oneOf(r.meal_type, ['breakfast', 'lunch', 'dinner', 'snack']), 'Tipo de comida inválido.');
  check(typeof r.food_name === 'string' && r.food_name !== '', 'La comida necesita un nombre.');
  check(r.grams === null || (isNum(r.grams) && r.grams > 0), 'La cantidad debe ser mayor que 0 g.');
  for (const k of ['kcal', 'protein_g', 'carbs_g', 'fat_g'] as const) {
    check(isNum(r[k]) && (r[k] as number) >= 0, 'Los valores nutricionales deben ser positivos.');
  }
  check(oneOf(r.entry_method, ['search', 'barcode', 'photo', 'manual', 'quick_add']), 'Método de registro inválido.');
  check(optNum(r.ml_confidence, 0, 1), 'Confianza del modelo inválida.');
}

export function validateBodyAssessmentRow(r: Row): void {
  check(r.scan_json == null || (r.method === 'photo' && readScan(r.scan_json) != null), 'Datos del escáner inválidos.');
  check(isDate(r.assessed_on), 'Fecha de evaluación inválida.');
  check(oneOf(r.method, ['photo', 'visual_reference', 'navy', 'known_value', 'combined', 'bmi_estimate']), 'Método de evaluación inválido.');
  check(isNum(r.body_fat_pct) && r.body_fat_pct > 2 && r.body_fat_pct < 70, 'El % de grasa debe estar entre 2 y 70.');
  check(
    isNum(r.body_fat_low_pct) && isNum(r.body_fat_high_pct) &&
      (r.body_fat_low_pct as number) <= (r.body_fat_pct as number) &&
      (r.body_fat_pct as number) <= (r.body_fat_high_pct as number),
    'El rango de % de grasa es incoherente.',
  );
  check(isNum(r.uncertainty_pct) && r.uncertainty_pct > 0, 'La incertidumbre debe ser positiva.');
  check(inRange(r.weight_kg, 20, 400), 'Peso de la evaluación fuera de rango.');
  check(isBool01(r.is_active), 'Valor "activa" inválido.');
}

export function validateAdjustmentRow(r: Row): void {
  check(isDate(r.evaluated_on), 'Fecha de revisión inválida.');
  check(oneOf(r.goal, ['cut', 'maintain', 'bulk']), 'Objetivo inválido.');
  check(
    oneOf(r.status, ['on_track', 'below_range', 'above_range', 'insufficient_data', 'cooldown', 'goal_too_recent']),
    'Estado de revisión inválido.',
  );
  check(isNum(r.previous_kcal) && isNum(r.new_kcal) && isNum(r.delta_kcal), 'Calorías de la revisión inválidas.');
  check(typeof r.reason === 'string', 'Falta la explicación de la revisión.');
}
