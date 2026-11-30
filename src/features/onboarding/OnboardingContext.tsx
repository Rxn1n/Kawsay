import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from 'react';

import type { ActivityLevel, BiologicalSex, Goal } from '../../core/types';
import { EMPTY_MANUAL_FORM, type ManualForm, type ManualMode } from '../body/manualEstimate';
import { parseDecimal } from '../../lib/nutrition';
import type { OnboardingBodyFat, OnboardingInput } from '../../services/planService';

export type BodyFatMode = 'skip' | ManualMode;
export type BodyFatForm = ManualForm;

export interface OnboardingDraft {
  sex: BiologicalSex | null;
  age: string;
  heightCm: string;
  weightKg: string;
  activityLevel: ActivityLevel | null;
  goal: Goal | null;
  bodyFatMode: BodyFatMode;
  bodyFatForm: BodyFatForm;
  bodyFat: OnboardingBodyFat | null;
}

const INITIAL_DRAFT: OnboardingDraft = {
  sex: null,
  age: '',
  heightCm: '',
  weightKg: '',
  activityLevel: null,
  goal: null,
  bodyFatMode: 'skip',
  bodyFatForm: EMPTY_MANUAL_FORM,
  bodyFat: null,
};

export interface BasicsErrors {
  sex?: string;
  age?: string;
  heightCm?: string;
  weightKg?: string;
}

/** Valida los datos base con los mismos límites que el motor metabólico. */
export function validateBasics(d: OnboardingDraft): BasicsErrors {
  const errors: BasicsErrors = {};
  if (!d.sex) errors.sex = 'Selecciona una opción.';
  const age = Number(d.age);
  if (!Number.isInteger(age) || age < 14 || age > 100) errors.age = 'Introduce una edad entre 14 y 100 años.';
  const h = parseDecimal(d.heightCm);
  if (!(h >= 100 && h <= 250)) errors.heightCm = 'Introduce una altura entre 100 y 250 cm.';
  const w = parseDecimal(d.weightKg);
  if (!(w >= 30 && w <= 350)) errors.weightKg = 'Introduce un peso entre 30 y 350 kg.';
  return errors;
}

/** Convierte el borrador en entrada tipada; null si falta algún dato. */
export function draftToInput(d: OnboardingDraft): OnboardingInput | null {
  if (Object.keys(validateBasics(d)).length > 0 || !d.sex || !d.activityLevel || !d.goal) return null;
  return {
    sex: d.sex,
    age: Number(d.age),
    heightCm: parseDecimal(d.heightCm),
    weightKg: parseDecimal(d.weightKg),
    activityLevel: d.activityLevel,
    goal: d.goal,
    bodyFat: d.bodyFatMode === 'skip' ? null : d.bodyFat,
  };
}

interface OnboardingContextValue {
  draft: OnboardingDraft;
  update: (patch: Partial<OnboardingDraft>) => void;
  updateBodyFatForm: (patch: Partial<BodyFatForm>) => void;
  reset: () => void;
}

const OnboardingContext = createContext<OnboardingContextValue | null>(null);

export function OnboardingProvider({ children }: { children: ReactNode }) {
  const [draft, setDraft] = useState<OnboardingDraft>(INITIAL_DRAFT);

  const update = useCallback((patch: Partial<OnboardingDraft>) => {
    setDraft((d) => {
      const next = { ...d, ...patch };
      // Si cambia el sexo, las siluetas y la fórmula de cadera cambian: invalidar estimación.
      if (patch.sex && patch.sex !== d.sex) {
        next.bodyFat = null;
        next.bodyFatForm = { ...next.bodyFatForm, visualId: null };
      }
      return next;
    });
  }, []);

  const updateBodyFatForm = useCallback((patch: Partial<BodyFatForm>) => {
    setDraft((d) => ({ ...d, bodyFatForm: { ...d.bodyFatForm, ...patch } }));
  }, []);

  const reset = useCallback(() => setDraft(INITIAL_DRAFT), []);

  const value = useMemo(
    () => ({ draft, update, updateBodyFatForm, reset }),
    [draft, update, updateBodyFatForm, reset],
  );
  return <OnboardingContext.Provider value={value}>{children}</OnboardingContext.Provider>;
}

export function useOnboarding(): OnboardingContextValue {
  const ctx = useContext(OnboardingContext);
  if (!ctx) throw new Error('useOnboarding debe usarse dentro de <OnboardingProvider>.');
  return ctx;
}
