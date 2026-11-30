import Dexie, { type EntityTable } from 'dexie';

import type { AdjustmentRow, BodyAssessmentRow, FoodRow, MealRow, ProfileRow, WeightRow } from './models';

/**
 * Base de datos local en IndexedDB (Dexie). Mantiene las mismas tablas y
 * columnas que el esquema SQLite de la versión nativa:
 *   user_profile · weight_logs · food_catalog · daily_meals · body_assessments · calorie_adjustments
 * Las restricciones CHECK/UNIQUE de SQL se aplican en `validation.ts` y en
 * los índices únicos (&) de Dexie.
 */

export const DATABASE_NAME = 'kawsay';

/** Versión del esquema (equivale a PRAGMA user_version). */
export const SCHEMA_VERSION = 1;

/** Modelo de visión importado por el usuario desde un archivo (opcional). */
export interface ModelFileRow {
  id: 'food' | 'pose';
  name: string;
  data: ArrayBuffer;
  created_at: string;
}

/** Índices por tabla: `++` autoincremental, `&` único. */
export const SCHEMA = {
  user_profile: 'id',
  weight_logs: '++id, &logged_on',
  food_catalog: '++id, &seed_key, &barcode, source',
  daily_meals: '++id, eaten_on, food_id',
  body_assessments: '++id, assessed_on, is_active',
  calorie_adjustments: '++id, evaluated_on',
  ml_models: 'id',
} as const;

export class KawsayDB extends Dexie {
  declare user_profile: EntityTable<ProfileRow, 'id'>;
  declare weight_logs: EntityTable<WeightRow, 'id'>;
  declare food_catalog: EntityTable<FoodRow, 'id'>;
  declare daily_meals: EntityTable<MealRow, 'id'>;
  declare body_assessments: EntityTable<BodyAssessmentRow, 'id'>;
  declare calorie_adjustments: EntityTable<AdjustmentRow, 'id'>;
  declare ml_models: EntityTable<ModelFileRow, 'id'>;

  constructor(name: string = DATABASE_NAME) {
    super(name);
    this.version(SCHEMA_VERSION).stores(SCHEMA);
  }
}

export type Db = KawsayDB;

/** Instancia única de la app (las pruebas crean las suyas). */
export const db = new KawsayDB();

export const nowIso = (): string => new Date().toISOString();
