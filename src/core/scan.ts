import { AnthropometryError, circumferencesFromSilhouette, estimateFromSilhouette,
  type EstimatedCircumferences, type SilhouetteCalibration } from './anthropometry';
import type { BiologicalSex } from './types';
import type { SilhouetteResult } from '../vision/poseSilhouette';

/** Solo medidas y controles de encuadre. Nunca píxeles ni puntos de la pose. */
export interface ScanInfo extends EstimatedCircumferences {
  frontCoverage: number;
  sideCoverage: number | null;
  calibrated: boolean;
}

export function readScan(json: unknown): ScanInfo | null {
  if (typeof json !== 'string' || json.length > 360) return null;
  try {
    const data = JSON.parse(json);
    const { neckCm, waistCm, hipCm, frontCoverage, sideCoverage, calibrated } = data;
    const coverage = (n: number) => Number.isInteger(n) && n >= 48 && n <= 100;
    if (Object.keys(data).length !== 6 || typeof calibrated !== 'boolean' ||
        !coverage(frontCoverage) || !(sideCoverage === null || coverage(sideCoverage)) ||
        ![neckCm, waistCm, hipCm].every(n => Number.isFinite(n) && n > 0 && n < 500)) return null;
    return { neckCm, waistCm, hipCm, frontCoverage, sideCoverage, calibrated };
  } catch {
    return null;
  }
}

/** Recalcular sin volver a procesar ni conservar la foto frontal. */
export function assessScan(
  profile: { sex: BiologicalSex; heightCm: number },
  front: SilhouetteResult,
  side: SilhouetteResult | null,
  calibration: SilhouetteCalibration | null,
) {
  const data = (side ?? front).measurements;
  if (!front.ok || !front.measurements || !data || (side && (!side.ok || !data.depthsPx))) return null;
  const cal = calibration && (calibration.view ?? 'front') === (side ? 'dual' : 'front') ? calibration : null;
  const input = { sex: profile.sex, heightCm: profile.heightCm, ...data };
  try {
    const scan: ScanInfo = {
      ...circumferencesFromSilhouette(input),
      frontCoverage: front.measurements.coverage,
      sideCoverage: side ? data.coverage : null,
      calibrated: !!cal && (cal.neck !== 1 || cal.waist !== 1 || cal.hip !== 1),
    };
    return { estimate: estimateFromSilhouette({ ...input, calibration: cal }), scan, error: null };
  } catch (e) {
    return { estimate: null, scan: null, error: e instanceof AnthropometryError ? e.message : 'No se pudo calcular la estimación.' };
  }
}
