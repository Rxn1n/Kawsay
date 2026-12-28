import type { SilhouetteCalibration } from '../../core/anthropometry';
import type { ISODate, KnownBodyFatSource } from '../../core/types';
import { nowIso, type Db } from '../db';
import { mapBodyAssessment, type AssessmentMethod, type BodyAssessment, type BodyAssessmentRow } from '../models';
import { validateBodyAssessmentRow } from '../validation';

export interface NewBodyAssessment {
  date: ISODate;
  method: AssessmentMethod;
  bodyFatPct: number;
  lowPct: number;
  highPct: number;
  uncertaintyPct: number;
  weightKg: number;
  leanMassKg: number;
  fatMassKg: number;
  neckCm?: number | null;
  waistCm?: number | null;
  hipCm?: number | null;
  knownSource?: KnownBodyFatSource | null;
  visualReferenceId?: string | null;
  calibration?: SilhouetteCalibration | null;
  scan?: BodyAssessment['scan'];
  notes?: string | null;
}

const newestFirst = (a: BodyAssessmentRow, b: BodyAssessmentRow) =>
  b.assessed_on.localeCompare(a.assessed_on) || b.id - a.id;

/**
 * Guarda una evaluación. Por defecto pasa a ser la activa (la que alimenta
 * Katch-McArdle) y desactiva la anterior en la misma transacción. Si se llama
 * dentro de otra transacción de Dexie que incluya esta tabla, se une a ella.
 */
export async function addBodyAssessment(
  db: Db,
  a: NewBodyAssessment,
  options: { activate?: boolean } = {},
): Promise<number> {
  const activate = options.activate ?? true;
  const row: Omit<BodyAssessmentRow, 'id'> = {
    assessed_on: a.date,
    method: a.method,
    body_fat_pct: a.bodyFatPct,
    body_fat_low_pct: a.lowPct,
    body_fat_high_pct: a.highPct,
    uncertainty_pct: a.uncertaintyPct,
    weight_kg: a.weightKg,
    lean_mass_kg: a.leanMassKg,
    fat_mass_kg: a.fatMassKg,
    neck_cm: a.neckCm ?? null,
    waist_cm: a.waistCm ?? null,
    hip_cm: a.hipCm ?? null,
    known_source: a.knownSource ?? null,
    visual_reference_id: a.visualReferenceId ?? null,
    scan_json: a.scan ? JSON.stringify(a.scan) : null,
    calibration_json: a.calibration ? JSON.stringify(a.calibration) : null,
    is_active: activate ? 1 : 0,
    notes: a.notes ?? null,
    created_at: nowIso(),
  };
  validateBodyAssessmentRow(row);
  return db.transaction('rw', db.body_assessments, async () => {
    if (activate) await db.body_assessments.where('is_active').equals(1).modify({ is_active: 0 });
    return (await db.body_assessments.add(row)) as number;
  });
}

export async function getActiveAssessment(db: Db): Promise<BodyAssessment | null> {
  const row = await db.body_assessments.where('is_active').equals(1).first();
  return row ? mapBodyAssessment(row) : null;
}

export async function listAssessments(db: Db, limit = 30): Promise<BodyAssessment[]> {
  const rows = await db.body_assessments.toArray();
  return rows.sort(newestFirst).slice(0, limit).map(mapBodyAssessment);
}

export async function listAssessmentsSince(db: Db, from: ISODate): Promise<BodyAssessment[]> {
  const rows = await db.body_assessments.where('assessed_on').aboveOrEqual(from).toArray();
  return rows.sort(newestFirst).map(mapBodyAssessment);
}

/** Calibración de silueta más reciente guardada (de una medición con cinta). */
export async function getLatestCalibration(db: Db, view: 'front' | 'dual' = 'front'): Promise<SilhouetteCalibration | null> {
  const rows = await db.body_assessments.toArray();
  for (const r of rows.filter(r => r.method === 'navy' && r.calibration_json).sort(newestFirst)) {
    const cal = mapBodyAssessment(r).calibration;
    if (cal && (cal.view ?? 'front') === view) return cal;
  }
  return null;
}

export async function deleteAssessment(db: Db, id: number): Promise<void> {
  await db.body_assessments.delete(id);
}
