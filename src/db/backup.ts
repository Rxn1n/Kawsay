import { SCHEMA_VERSION, type Db } from './db';
import { seedDishCatalog } from '../services/estimateFoods';
import { seedFoodCatalog } from './seed';
import {
  validateAdjustmentRow,
  validateBodyAssessmentRow,
  validateFoodRow,
  validateMealRow,
  validateProfileRow,
  validateWeightRow,
} from './validation';

/**
 * Respaldo completo en JSON. Mismo formato que la versión nativa (SQLite):
 * un respaldo exportado desde la app Expo se puede importar aquí.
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
] as const;
export type BackupTable = (typeof BACKUP_TABLES)[number];

/** Columnas de cada tabla (iguales al esquema SQL). Lo demás se ignora al importar. */
export const TABLE_COLUMNS: Record<BackupTable, readonly string[]> = {
  user_profile: [
    'id', 'display_name', 'sex', 'birth_date', 'height_cm', 'activity_level', 'goal', 'goal_started_on',
    'target_kcal', 'protein_g', 'carbs_g', 'fat_g', 'last_adjustment_on', 'auto_adjust', 'unit_system',
    'onboarding_done', 'created_at', 'updated_at',
  ],
  food_catalog: [
    'id', 'seed_key', 'barcode', 'name', 'search_name', 'brand', 'category', 'source', 'kcal_100g',
    'protein_100g', 'carbs_100g', 'fat_100g', 'fiber_100g', 'default_serving_g', 'portions_json', 'ml_label',
    'is_favorite', 'use_count', 'last_used_at', 'created_at', 'updated_at',
  ],
  weight_logs: ['id', 'logged_on', 'weight_kg', 'note', 'created_at', 'updated_at'],
  daily_meals: [
    'id', 'eaten_on', 'meal_type', 'food_id', 'food_name', 'grams', 'portion_label', 'kcal', 'protein_g',
    'carbs_g', 'fat_g', 'entry_method', 'ml_confidence', 'created_at', 'updated_at',
  ],
  body_assessments: [
    'id', 'assessed_on', 'method', 'body_fat_pct', 'body_fat_low_pct', 'body_fat_high_pct', 'uncertainty_pct',
    'weight_kg', 'lean_mass_kg', 'fat_mass_kg', 'neck_cm', 'waist_cm', 'hip_cm', 'known_source',
    'visual_reference_id', 'calibration_json', 'is_active', 'notes', 'created_at',
  ],
  calorie_adjustments: [
    'id', 'evaluated_on', 'goal', 'status', 'previous_kcal', 'new_kcal', 'delta_kcal', 'previous_week_avg_kg',
    'current_week_avg_kg', 'observed_rate_pct', 'reason', 'created_at',
  ],
};

const VALIDATORS: Record<BackupTable, (r: Record<string, unknown>) => void> = {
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
    const rows = data.tables[t] ?? [];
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

/**
 * Reemplaza TODOS los datos locales por los del respaldo dentro de una
 * transacción: si una fila no es válida, la base queda como estaba.
 */
export async function restoreBackup(db: Db, backup: BackupFile): Promise<{ rows: number }> {
  // Validar todo antes de tocar la base.
  const prepared = BACKUP_TABLES.map((t) => {
    const rows = backup.tables[t].map((r, i) => {
      const row = normalizeRow(t, r);
      try {
        VALIDATORS[t](row);
      } catch (e) {
        throw new BackupError(`Fila ${i + 1} de "${t}": ${e instanceof Error ? e.message : String(e)}`);
      }
      return row;
    });
    return { t, rows };
  });

  let total = 0;
  await db.transaction('rw', allTables(db), async () => {
    for (const t of [...BACKUP_TABLES].reverse()) await tableOf(db, t).clear();
    for (const { t, rows } of prepared) {
      if (rows.length === 0) continue;
      await (tableOf(db, t) as unknown as { bulkAdd(r: unknown[]): Promise<unknown> }).bulkAdd(rows);
      total += rows.length;
    }
  });
  // Garantiza el catálogo básico aunque el respaldo no lo incluyera.
  await seedFoodCatalog(db);
  await seedDishCatalog(db);
  return { rows: total };
}

/** Borra todos los datos del usuario y vuelve a sembrar el catálogo básico. */
export async function resetAllData(db: Db): Promise<void> {
  await db.transaction('rw', allTables(db), async () => {
    for (const t of BACKUP_TABLES) await tableOf(db, t).clear();
  });
  await seedFoodCatalog(db);
  await seedDishCatalog(db);
}
