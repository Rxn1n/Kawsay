import {
  bodyComposition,
  combineEstimates,
  computeSilhouetteCalibration,
  type SilhouetteCalibration,
} from '../core/anthropometry';
import { addDays, diffInDays, isValidISODate } from '../core/dateUtils';
import type { BiologicalSex, BodyFatEstimate, ISODate, KnownBodyFatSource } from '../core/types';
import type { AssessmentMethod, BodyAssessment } from '../db/models';
import { addBodyAssessment, getLatestWeight, listAssessmentsSince, deleteAssessment } from '../db/repositories';
import type { Db } from '../db/db';
import { recalculatePlan } from './planService';

export interface AssessmentExtras {
  neckCm?: number | null;
  waistCm?: number | null;
  hipCm?: number | null;
  knownSource?: KnownBodyFatSource | null;
  visualReferenceId?: string | null;
  notes?: string | null;
  measuredOn?: ISODate;
  measuredWeight?: number;
  activate?: boolean;
  scan?: BodyAssessment['scan'];
}

export type SavableEstimate = Omit<BodyFatEstimate, 'method'> & { method: AssessmentMethod };

/** Días máximos entre una foto y una medición con cinta para calibrar. */
export const CALIBRATION_WINDOW_DAYS = 1;
/** Ventana para combinar métodos distintos. */
export const COMBINE_WINDOW_DAYS = 14;

/**
 * Si hay una evaluación por foto (con circunferencias estimadas) cerca de esta
 * medición con cinta, calcula factores de calibración para futuras fotos.
 */
async function calibrationFor(
  db: Db,
  today: ISODate,
  measured: { neckCm: number; waistCm: number; hipCm?: number | null },
): Promise<SilhouetteCalibration | null> {
  const recent = await listAssessmentsSince(db, addDays(today, -CALIBRATION_WINDOW_DAYS));
  const distance = (a: BodyAssessment) => Math.abs(diffInDays(a.date, today));
  const photo = recent.sort((a, b) => distance(a) - distance(b) || b.id - a.id).find(
    (a) =>
      a.method === 'photo' &&
      a.neckCm !== null &&
      a.waistCm !== null &&
      Math.abs(diffInDays(a.date, today)) <= CALIBRATION_WINDOW_DAYS,
  );
  if (!photo || photo.neckCm === null || photo.waistCm === null) return null;
  const factors = computeSilhouetteCalibration(
    photo.scan ?? { neckCm: photo.neckCm, waistCm: photo.waistCm, hipCm: photo.hipCm },
    measured,
  );
  return photo.scan?.sideCoverage ? { ...factors, view: 'dual' } : factors;
}

/**
 * Guarda una evaluación corporal como activa y recalcula el plan (la TMB pasa
 * a Katch-McArdle). Devuelve el id creado.
 */
export async function saveBodyEstimate(
  db: Db,
  estimate: SavableEstimate,
  extras: AssessmentExtras,
  today: ISODate,
): Promise<number> {
  const date = extras.measuredOn ?? today;
  if (!isValidISODate(date) || date > today) throw new Error('Elige una fecha válida hasta hoy.');
  return db.transaction('rw', [db.user_profile, db.weight_logs, db.body_assessments], async () => {
    const weight = extras.measuredWeight != null ? { weightKg: extras.measuredWeight } : await getLatestWeight(db, date);
    if (!weight) throw new Error('Indica el peso de esa fecha para guardar el registro.');
    if (!(weight.weightKg >= 30 && weight.weightKg <= 350)) throw new Error('Revisa el peso indicado.');
    const comp = bodyComposition(weight.weightKg, estimate.bodyFatPct, {
      lowPct: estimate.lowPct,
      highPct: estimate.highPct,
    });

    const calibration =
      estimate.method === 'navy' && extras.neckCm && extras.waistCm
        ? await calibrationFor(db, date, { neckCm: extras.neckCm, waistCm: extras.waistCm, hipCm: extras.hipCm ?? null })
        : null;

    const id = await addBodyAssessment(db, {
      date,
      method: estimate.method,
      bodyFatPct: estimate.bodyFatPct,
      lowPct: estimate.lowPct,
      highPct: estimate.highPct,
      uncertaintyPct: estimate.uncertaintyPct,
      weightKg: weight.weightKg,
      leanMassKg: comp.leanMassKg,
      fatMassKg: comp.fatMassKg,
      neckCm: extras.neckCm ?? null,
      waistCm: extras.waistCm ?? null,
      hipCm: extras.hipCm ?? null,
      knownSource: extras.knownSource ?? null,
      visualReferenceId: extras.visualReferenceId ?? null,
      calibration,
      scan: extras.scan,
      notes: extras.notes?.trim().slice(0, 300) || null,
    }, { activate: extras.activate ?? date === today });
    if (extras.activate ?? date === today) await recalculatePlan(db, today);
    return id;
  });
}

export async function updateAssessment(db: Db, id: number, action: 'activate' | 'delete', today: ISODate) {
  await db.transaction('rw', [db.user_profile, db.weight_logs, db.body_assessments], async () => {
    const row = await db.body_assessments.get(id);
    if (!row) throw new Error('La evaluación ya no existe.');
    if (action === 'delete') await deleteAssessment(db, id);
    else {
      await db.body_assessments.where('is_active').equals(1).modify({ is_active: 0 });
      await db.body_assessments.update(id, { is_active: 1 });
    }
    if (action === 'activate' || row.is_active) await recalculatePlan(db, today);
  });
}

function toEstimate(a: BodyAssessment): BodyFatEstimate | null {
  // La estimación por IMC es demasiado imprecisa para combinarla con mediciones reales.
  if (a.method === 'combined' || a.method === 'bmi_estimate') return null;
  return {
    method: a.method,
    bodyFatPct: a.bodyFatPct,
    lowPct: a.lowPct,
    highPct: a.highPct,
    uncertaintyPct: a.uncertaintyPct,
  };
}

export interface CombinedSuggestion {
  estimate: BodyFatEstimate & { sources: BodyFatEstimate['method'][] };
  basedOn: BodyAssessment[];
}

/**
 * Si en las últimas 2 semanas hay evaluaciones con métodos distintos, propone
 * combinarlas (varianza inversa: el método más preciso pesa más).
 */
export async function getCombinedSuggestion(
  db: Db,
  today: ISODate,
  sex: BiologicalSex,
): Promise<CombinedSuggestion | null> {
  const recent = await listAssessmentsSince(db, addDays(today, -COMBINE_WINDOW_DAYS));
  const latestByMethod = new Map<string, BodyAssessment>();
  for (const a of recent) {
    if (a.method !== 'combined' && a.method !== 'bmi_estimate' && !latestByMethod.has(a.method)) latestByMethod.set(a.method, a);
  }
  const basedOn = [...latestByMethod.values()];
  if (basedOn.length < 2) return null;
  const estimates = basedOn.map(toEstimate).filter((e): e is BodyFatEstimate => e !== null);
  return { estimate: combineEstimates(sex, estimates), basedOn };
}

export async function saveCombinedEstimate(db: Db, today: ISODate, sex: BiologicalSex): Promise<number | null> {
  const suggestion = await getCombinedSuggestion(db, today, sex);
  if (!suggestion) return null;
  const { estimate } = suggestion;
  return saveBodyEstimate(
    db,
    { ...estimate, method: 'combined' },
    { notes: `Combinación de: ${estimate.sources.join(', ')}` },
    today,
  );
}
