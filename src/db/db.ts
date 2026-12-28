import type { Lot, Movement } from '../core/pantry';
import type { LinkRow } from '../core/kage';
import type { CheckIn } from '../core/checkIn';
import type { WeekRow } from '../features/planner/week';
import Dexie, { type EntityTable } from 'dexie';

import type { AdjustmentRow, BodyAssessmentRow, FoodRow, MealRow, ProfileRow, WeightRow } from './models';

/**
 * Base de datos local en IndexedDB (Dexie). La versión 2 añade hidratación,
 * recetas, metas deportivas e identificadores de registro al esquema base:
 *   user_profile · weight_logs · food_catalog · daily_meals · body_assessments · calorie_adjustments
 * Las restricciones CHECK/UNIQUE de SQL se aplican en `validation.ts` y en
 * los índices únicos (&) de Dexie.
 */

export const DATABASE_NAME = 'kawsay';

/** Versión del esquema (equivale a PRAGMA user_version). */
export const SCHEMA_VERSION = 6;

/** Modelo de visión importado por el usuario desde un archivo (opcional). */
export interface ModelFileRow {
  id: 'food' | 'pose';
  name: string;
  data: ArrayBuffer;
  created_at: string;
}

/** Índices por tabla: `++` autoincremental, `&` único. */
const V1 = {
  user_profile: 'id',
  weight_logs: '++id, &logged_on',
  food_catalog: '++id, &seed_key, &barcode, source',
  daily_meals: '++id, eaten_on, food_id',
  body_assessments: '++id, assessed_on, is_active',
  calorie_adjustments: '++id, evaluated_on',
  ml_models: 'id',
} as const;

const V2 = {
  ...V1,
  hydration: '++id, logged_on',
  daily_meals: '++id, eaten_on, food_id, &request_id',
} as const;

const V3 = { ...V2, meal_weeks: 'id' } as const;
const V4 = { ...V3, check_ins: 'id' } as const;
export const V5 = { ...V4, kage_link: 'id' } as const;
export const SCHEMA = { ...V5, pantry_lots: 'id, food_id', pantry_moves: 'id, meal_id' } as const;

export interface WaterRow {
  id: number;
  logged_on: string;
  ml: number;
  created_at: string;
}

export class KawsayDB extends Dexie {
  declare user_profile: EntityTable<ProfileRow, 'id'>;
  declare weight_logs: EntityTable<WeightRow, 'id'>;
  declare food_catalog: EntityTable<FoodRow, 'id'>;
  declare daily_meals: EntityTable<MealRow, 'id'>;
  declare body_assessments: EntityTable<BodyAssessmentRow, 'id'>;
  declare calorie_adjustments: EntityTable<AdjustmentRow, 'id'>;
  declare pantry_lots: EntityTable<Lot, 'id'>;
  declare pantry_moves: EntityTable<Movement, 'id'>;
  declare kage_link: EntityTable<LinkRow, 'id'>;
  declare check_ins: EntityTable<CheckIn, 'id'>;
  declare meal_weeks: EntityTable<WeekRow, 'id'>;
  declare hydration: EntityTable<WaterRow, 'id'>;
  declare ml_models: EntityTable<ModelFileRow, 'id'>;

  constructor(name: string = DATABASE_NAME) {
    super(name);
    this.version(1).stores(V1);
    this.version(2).stores(V2);
    this.version(3).stores(V3);
    this.version(4).stores(V4);
    this.version(5).stores(V5);
    this.version(SCHEMA_VERSION).stores(SCHEMA);
  }
}

export type Db = KawsayDB;

/** Instancia única de la app (las pruebas crean las suyas). */
export const db = new KawsayDB();

export const nowIso = (): string => new Date().toISOString();
