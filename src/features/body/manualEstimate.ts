import {
  AnthropometryError,
  estimateFromKnownValue,
  estimateFromNavy,
  estimateFromVisualReference,
} from '../../core/anthropometry';
import type { BiologicalSex, BodyFatEstimate, KnownBodyFatSource } from '../../core/types';
import { parseDecimal } from '../../lib/nutrition';

export type ManualMode = 'visual' | 'tape' | 'known';

export interface ManualForm {
  visualId: string | null;
  neck: string;
  waist: string;
  hip: string;
  knownValue: string;
  knownSource: KnownBodyFatSource;
}

export const EMPTY_MANUAL_FORM: ManualForm = {
  visualId: null,
  neck: '',
  waist: '',
  hip: '',
  knownValue: '',
  knownSource: 'bioimpedance_scale',
};

export interface ManualEstimateValue {
  estimate: BodyFatEstimate;
  neckCm?: number | null;
  waistCm?: number | null;
  hipCm?: number | null;
  knownSource?: KnownBodyFatSource | null;
  visualReferenceId?: string | null;
}

export interface ManualEstimateResult {
  value: ManualEstimateValue | null;
  /** Mensaje para el usuario si los datos son incoherentes. */
  error: string | null;
}

/** Calcula la estimación de cualquiera de los tres métodos manuales. */
export function computeManualEstimate(
  mode: ManualMode,
  form: ManualForm,
  sex: BiologicalSex,
  heightCm: number,
): ManualEstimateResult {
  try {
    if (mode === 'visual') {
      if (!form.visualId) return { value: null, error: null };
      return {
        value: { estimate: estimateFromVisualReference(form.visualId), visualReferenceId: form.visualId },
        error: null,
      };
    }
    if (mode === 'tape') {
      const neck = parseDecimal(form.neck);
      const waist = parseDecimal(form.waist);
      const hip = parseDecimal(form.hip);
      if (!(neck > 0) || !(waist > 0) || (sex === 'female' && !(hip > 0))) return { value: null, error: null };
      const hipCm = hip > 0 ? hip : null;
      return {
        value: {
          estimate: estimateFromNavy({ sex, heightCm, neckCm: neck, waistCm: waist, hipCm }),
          neckCm: neck,
          waistCm: waist,
          hipCm,
        },
        error: null,
      };
    }
    const pct = parseDecimal(form.knownValue);
    if (!(pct > 0)) return { value: null, error: null };
    return {
      value: { estimate: estimateFromKnownValue(sex, pct, form.knownSource), knownSource: form.knownSource },
      error: null,
    };
  } catch (e) {
    return { value: null, error: e instanceof AnthropometryError ? e.message : 'No se pudo calcular.' };
  }
}
