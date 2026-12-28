import { validateLink } from '../core/kage';
import { validateCheckIn } from '../core/checkIn';
import { readWeek } from '../features/planner/week';
import { todayLocalISODate, ageFromBirthDate } from '../core/dateUtils';
import { validateLot, validateMovement } from '../core/pantry';
import { SCHEMA_VERSION, type Db } from './db';
import { normalizeSearchText } from './repositories/foodRepo';
import { recipeDetails } from '../services/recipes';
import { seedDishCatalog } from '../services/estimateFoods';
import { seedFoodCatalog } from './seed';
import {
  validateAdjustmentRow,
  validateBodyAssessmentRow,
  validateFoodRow,
  validateMealRow,
  validateProfileRow,
  validateWeightRow,
  validateWaterRow,
} from './validation';

/**
 * Respaldo en JSON v5. También admite exportaciones de los esquemas 1 a 4.
 */

export const BACKUP_APP_ID = 'kawsay';
/** Identificadores aceptados al importar (respaldos de la versión nativa, antes llamada FitLocal). */
export const ACCEPTED_BACKUP_APP_IDS: readonly string[] = [BACKUP_APP_ID, 'fitlocal'];

/** Tablas incluidas, en orden seguro para restaurar (padres primero). */
export const BACKUP_TABLES = [
  'user_profile',
  'food_catalog',
  'weight_logs',
  'daily_meals',
  'body_assessments',
  'calorie_adjustments',
  'hydration',
  'meal_weeks',
  'check_ins',
  'kage_link',
  'pantry_lots',
  'pantry_moves',
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];

/** Columnas de cada tabla (iguales al esquema SQL). Lo demás se ignora al importar. */
export const TABLE_COLUMNS: Record<BackupTable, readonly string[]> = {
  pantry_lots: ['id', 'food_id', 'grams', 'expires'],
  pantry_moves: ['id', 'food_id', 'grams', 'expires', 'lot_id', 'meal_id'],
  kage_link: ['id', 'snapshot', 'synced_at'],
  check_ins: ['id', 'sleep_min', 'energy', 'recovery', 'activity', 'duration_min', 'notes', 'revision'],
  meal_weeks: ['id', 'plan_json'],
  hydration: ['id', 'logged_on', 'ml', 'created_at'],
  user_profile: [
    'focus',
    'id', 'display_name', 'sex', 'birth_date', 'height_cm', 'activity_level', 'goal', 'goal_started_on',
    'target_kcal', 'protein_g', 'carbs_g', 'fat_g', 'last_adjustment_on', 'auto_adjust', 'unit_system',
    'onboarding_done', 'created_at', 'updated_at',
  ],
  food_catalog: [
    'recipe_json',
    'id', 'seed_key', 'barcode', 'name', 'search_name', 'brand', 'category', 'source', 'kcal_100g',
    'protein_100g', 'carbs_100g', 'fat_100g', 'fiber_100g', 'default_serving_g', 'portions_json', 'ml_label',
    'is_favorite', 'use_count', 'last_used_at', 'created_at', 'updated_at',
  ],
  weight_logs: ['id', 'logged_on', 'weight_kg', 'note', 'created_at', 'updated_at'],
  daily_meals: [
    'request_id', 'photo_hint',
    'id', 'eaten_on', 'meal_type', 'food_id', 'food_name', 'grams', 'portion_label', 'kcal', 'protein_g',
    'carbs_g', 'fat_g', 'entry_method', 'ml_confidence', 'created_at', 'updated_at',
  ],
  body_assessments: [
    'id', 'assessed_on', 'method', 'body_fat_pct', 'body_fat_low_pct', 'body_fat_high_pct', 'uncertainty_pct',
    'weight_kg', 'lean_mass_kg', 'fat_mass_kg', 'neck_cm', 'waist_cm', 'hip_cm', 'known_source',
    'visual_reference_id', 'calibration_json', 'scan_json', 'is_active', 'notes', 'created_at',
  ],
  calorie_adjustments: [
    'id', 'evaluated_on', 'goal', 'status', 'previous_kcal', 'new_kcal', 'delta_kcal', 'previous_week_avg_kg',
    'current_week_avg_kg', 'observed_rate_pct', 'reason', 'created_at',
  ],
};

const VALIDATORS: Record<BackupTable, (r: Record<string, unknown>) => void> = {
  pantry_lots: validateLot,
  pantry_moves: validateMovement,
  kage_link: validateLink,
  check_ins: validateCheckIn,
  meal_weeks: row => { readWeek(row); },
  hydration: validateWaterRow,
  user_profile: validateProfileRow,
  food_catalog: validateFoodRow,
  weight_logs: validateWeightRow,
  daily_meals: validateMealRow,
  body_assessments: validateBodyAssessmentRow,
  calorie_adjustments: validateAdjustmentRow,
};

export type BackupRow = Record<string, string | number | null>;

export interface BackupFile {
  app: typeof BACKUP_APP_ID;
  schemaVersion: number;
  exportedAt: string;
  tables: Record<BackupTable, BackupRow[]>;
}

export class BackupError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BackupError';
  }
}

const tableOf = (db: Db, t: BackupTable) => db[t];
const allTables = (db: Db) => BACKUP_TABLES.map((t) => tableOf(db, t));

export async function createBackup(db: Db, now: Date = new Date()): Promise<BackupFile> {
  return db.transaction('r', allTables(db), async () => {
    const tables = {} as Record<BackupTable, BackupRow[]>;
    for (const t of BACKUP_TABLES) {
      const rows = (await tableOf(db, t).toArray()) as unknown as Record<string, unknown>[];
      tables[t] = rows.map((r) => {
        const out: BackupRow = {};
        for (const c of TABLE_COLUMNS[t]) {
          const v = r[c];
          out[c] = v === undefined ? null : (v as string | number | null);
        }
        return out;
      });
    }
    return { app: BACKUP_APP_ID, schemaVersion: SCHEMA_VERSION, exportedAt: now.toISOString(), tables };
  });
}

export function countBackupRows(b: BackupFile): number {
  return BACKUP_TABLES.reduce((sum, t) => sum + b.tables[t].length, 0);
}

const isPlainObject = (v: unknown): v is Record<string, unknown> =>
  typeof v === 'object' && v !== null && !Array.isArray(v);

/** Valida la estructura de un respaldo. Lanza `BackupError` con un mensaje para el usuario. */
export function parseBackup(text: string): BackupFile {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new BackupError('El archivo no es un JSON válido.');
  }
  if (!isPlainObject(data) || typeof data.app !== 'string' || !ACCEPTED_BACKUP_APP_IDS.includes(data.app)) {
    throw new BackupError('El archivo no es un respaldo de Kawsay.');
  }
  const version = data.schemaVersion;
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) {
    throw new BackupError('El respaldo no indica una versión válida.');
  }
  if (version > SCHEMA_VERSION) {
    throw new BackupError(`El respaldo es de una versión más nueva de la app (v${version}). Actualiza Kawsay para importarlo.`);
  }
  if (!isPlainObject(data.tables)) throw new BackupError('El respaldo no contiene tablas.');

  const tables = {} as Record<BackupTable, BackupRow[]>;
  for (const t of BACKUP_TABLES) {
    const legacy = (version < 6 && (t === 'pantry_lots' || t === 'pantry_moves')) || (version < 5 && t === 'kage_link') || (version < 4 && t === 'check_ins') || (version < 3 && t === 'meal_weeks') || (version === 1 && (t === 'hydration' || data.app === 'fitlocal'));
    const rows = legacy && !(t in data.tables) ? [] : data.tables[t];
    if (!Array.isArray(rows)) throw new BackupError(`La tabla "${t}" del respaldo está dañada.`);
    tables[t] = rows.map((row, i) => {
      if (!isPlainObject(row)) throw new BackupError(`Fila ${i + 1} de "${t}" inválida.`);
      const clean: BackupRow = {};
      for (const [k, v] of Object.entries(row)) {
        if (v === null || typeof v === 'string' || typeof v === 'number') clean[k] = v;
        else if (typeof v === 'boolean') clean[k] = v ? 1 : 0;
        else throw new BackupError(`Valor no admitido en "${t}.${k}" (fila ${i + 1}).`);
      }
      return clean;
    });
  }
  if (tables.user_profile.length > 1) throw new BackupError('El respaldo contiene más de un perfil.');
  return {
    app: BACKUP_APP_ID,
    schemaVersion: version,
    exportedAt: typeof data.exportedAt === 'string' ? data.exportedAt : '',
    tables,
  };
}

/** Deja solo columnas conocidas y rellena las que falten con null. */
function normalizeRow(t: BackupTable, row: BackupRow): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const c of TABLE_COLUMNS[t]) out[c] = row[c] ?? null;
  return out;
}

/** Comprueba el contenido sin abrir una transacción de escritura. */
export function prepareBackup(backup: BackupFile) {
  const prepared = BACKUP_TABLES.map((t) => {
    const rows = backup.tables[t].map((r, i) => {
      const row = normalizeRow(t, r);
      try {
        VALIDATORS[t](row);
        if (t === 'food_catalog') {
          if (row.recipe_json != null) recipeDetails(String(row.recipe_json));
          if (typeof row.search_name !== 'string') row.search_name = normalizeSearchText(String(row.name));
        }
      } catch (e) {
        throw new BackupError(`Fila ${i + 1} de "${t}": ${e instanceof Error ? e.message : String(e)}`);
      }
      return row;
    });
    const columns = t === 'food_catalog' ? ['seed_key', 'barcode'] :
      t === 'daily_meals' ? ['request_id'] : t === 'weight_logs' ? ['logged_on'] : [];
    for (const key of ['id', ...columns]) {
      const seen = new Set<unknown>();
      for (const row of rows) {
        const value = row[key];
        if (value == null) continue;
        if (seen.has(value)) throw new BackupError('Valor duplicado en ' + t + ' (' + key + ').');
        seen.add(value);
      }
    }
    return { t, rows };
  });

  // Se valida el grafo antes de sustituir las tablas. Un ingrediente ausente
  // o un ciclo harían que una receta restaurada no se pudiese editar.
  const ids = new Set(backup.tables.food_catalog.map(row => row.id));
  const recipes = new Map<number, number[]>();
  for (const row of backup.tables.food_catalog) {
    if (row.recipe_json == null) continue;
    if (typeof row.id !== 'number' || row.source !== 'user') throw new BackupError('Receta sin identificador válido.');
    const parts = recipeDetails(String(row.recipe_json)).items.map(item => item.foodId);
    if (parts.some(id => !ids.has(id))) throw new BackupError('El respaldo contiene una receta con ingredientes ausentes.');
    recipes.set(row.id, parts);
  }
  while (recipes.size > 0) {
    const count = recipes.size;
    for (const [id, parts] of recipes) {
      if (!parts.some(part => recipes.has(part))) recipes.delete(id);
    }
    if (count === recipes.size) throw new BackupError('El respaldo contiene recetas con referencias circulares.');
  }

  const leaves = new Set(backup.tables.food_catalog.flatMap(r =>
    typeof r.id === 'number' && r.recipe_json == null ? [r.id] : []));
  const meals = new Set(backup.tables.daily_meals.map(r => r.id));
  if (backup.tables.pantry_lots.some(r => !leaves.has(Number(r.food_id))) ||
      backup.tables.pantry_moves.some(r => !leaves.has(Number(r.food_id)) || !meals.has(r.meal_id))) {
    throw new BackupError('La despensa contiene referencias a alimentos o registros ausentes.');
  }
  const weeks = prepared.find(p => p.t === 'meal_weeks')!.rows;
  for (const row of weeks) {
    try { row.plan_json = JSON.stringify(readWeek(row, leaves)); }
    catch { throw new BackupError('El menú contiene ingredientes ausentes o inválidos.'); }
  }

  if (backup.tables.kage_link.length > 1) throw new BackupError('Solo se permite una conexión con KAGE.');
  const profile = backup.tables.user_profile[0];
  if (!profile || backup.tables.user_profile.length !== 1) throw new BackupError('El respaldo necesita un perfil.');
  const today = todayLocalISODate();
  const age = ageFromBirthDate(String(profile.birth_date), today);
  if (age < 14 || age > 100) throw new BackupError('Edad de perfil fuera de rango.');
  if (age < 18) {
    const stored = prepared.find(p => p.t === 'user_profile')!.rows[0]!;
    Object.assign(stored, { goal: 'maintain', auto_adjust: 0, target_kcal: null, protein_g: null, fat_g: null, carbs_g: null });
  }
  const weights = backup.tables.weight_logs.filter(w => String(w.logged_on) <= today)
    .sort((a,b) => String(b.logged_on).localeCompare(String(a.logged_on)));
  const weight = Number(weights[0]?.weight_kg);
  if (profile.onboarding_done && !(weight >= 30 && weight <= 350)) throw new BackupError('El perfil no tiene un peso utilizable.');
  if (backup.tables.body_assessments.filter(a => a.is_active).length > 1) throw new BackupError('Hay varias evaluaciones activas.');
  return prepared;
}

/** Revalida y reemplaza los registros en una única transacción. */
export async function restoreBackup(db: Db, backup: BackupFile): Promise<{ rows: number }> {
  const prepared = prepareBackup(backup);
  let total = 0;
  await db.transaction('rw', allTables(db), async () => {
    for (const t of [...BACKUP_TABLES].reverse()) await tableOf(db, t).clear();
    for (const { t, rows } of prepared) {
      if (rows.length === 0) continue;
      await (tableOf(db, t) as unknown as { bulkAdd(r: unknown[]): Promise<unknown> }).bulkAdd(rows);
      total += rows.length;
    }
    await seedFoodCatalog(db);
    await seedDishCatalog(db);
  });
  return { rows: total };
}

/** Borra todos los datos del usuario y vuelve a sembrar el catálogo básico. */
export async function resetAllData(db: Db): Promise<void> {
  await db.transaction('rw', allTables(db), async () => {
    for (const t of BACKUP_TABLES) await tableOf(db, t).clear();
    await seedFoodCatalog(db);
    await seedDishCatalog(db);
  });
}
