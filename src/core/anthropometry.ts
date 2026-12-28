import type {
  BiologicalSex,
  BodyComposition,
  BodyFatEstimate,
  KnownBodyFatSource,
} from './types';

/**
 * Motor antropométrico: % de grasa corporal y masa magra.
 *
 * Fuentes de estimación (de mayor a menor precisión típica):
 *  1. Valor conocido (DEXA, BodPod, plicómetro, báscula de bioimpedancia).
 *  2. Fórmula de la Marina de EE. UU. con cinta métrica (Hodgdon & Beckett, 1984).
 *  3. Foto local: anchos de silueta → circunferencias aproximadas → fórmula Marina.
 *  4. Comparador visual de siluetas por rangos.
 *
 * Cada estimación lleva una incertidumbre (≈1 DE) para poder combinarlas
 * por varianza inversa en `combineEstimates`.
 */

export class AnthropometryError extends Error {
  constructor(
    public readonly code:
      | 'INVALID_INPUT'
      | 'WAIST_NOT_GREATER_THAN_NECK'
      | 'HIP_REQUIRED'
      | 'OUT_OF_PLAUSIBLE_RANGE'
      | 'UNKNOWN_REFERENCE'
      | 'NO_ESTIMATES',
    message: string,
  ) {
    super(message);
    this.name = 'AnthropometryError';
  }
}

/** Límites fisiológicos plausibles de % graso para aceptar un resultado. */
export const BODY_FAT_PLAUSIBLE_RANGE: Record<BiologicalSex, { min: number; max: number }> = {
  male: { min: 3, max: 60 },
  female: { min: 8, max: 65 },
};

/** Error típico (≈1 DE, puntos de %) de cada método frente a métodos de referencia. */
export const METHOD_UNCERTAINTY = {
  navy: 3.5,
  photoUncalibrated: 6,
  photoCalibrated: 4.5,
  visualReference: 4,
  known: {
    dexa: 2,
    bod_pod: 2.5,
    hydrostatic: 2.5,
    caliper: 3.5,
    bioimpedance_scale: 5,
    other: 5,
  } satisfies Record<KnownBodyFatSource, number>,
} as const;

// ───────────────────────────── Utilidades ─────────────────────────────

const round1 = (n: number): number => Math.round(n * 10) / 10;

function assertPositiveFinite(value: number, field: string): void {
  if (!Number.isFinite(value) || value <= 0) {
    throw new AnthropometryError('INVALID_INPUT', `"${field}" debe ser un número mayor que 0.`);
  }
}

function assertPlausibleBodyFat(sex: BiologicalSex, pct: number, context: string): void {
  const { min, max } = BODY_FAT_PLAUSIBLE_RANGE[sex];
  if (!Number.isFinite(pct) || pct < min || pct > max) {
    throw new AnthropometryError(
      'OUT_OF_PLAUSIBLE_RANGE',
      `${context}: ${round1(pct)} % está fuera del rango plausible (${min}–${max} %). ` +
        'Revisa que las medidas estén en centímetros y tomadas correctamente.',
    );
  }
}

function buildEstimate(
  sex: BiologicalSex,
  method: BodyFatEstimate['method'],
  pct: number,
  uncertainty: number,
  detail?: string,
): BodyFatEstimate {
  const { min, max } = BODY_FAT_PLAUSIBLE_RANGE[sex];
  return {
    method,
    bodyFatPct: round1(pct),
    lowPct: round1(Math.max(min, pct - uncertainty)),
    highPct: round1(Math.min(max, pct + uncertainty)),
    uncertaintyPct: uncertainty,
    ...(detail !== undefined ? { detail } : {}),
  };
}

// ───────────────────────────── IMC ─────────────────────────────

export function bmi(weightKg: number, heightCm: number): number {
  assertPositiveFinite(weightKg, 'peso');
  assertPositiveFinite(heightCm, 'altura');
  const m = heightCm / 100;
  return round1(weightKg / (m * m));
}

/** Peso correspondiente a un IMC dado para una altura. */
export function weightForBmi(targetBmi: number, heightCm: number): number {
  assertPositiveFinite(targetBmi, 'IMC');
  assertPositiveFinite(heightCm, 'altura');
  const m = heightCm / 100;
  return targetBmi * m * m;
}

// ─────────────────────── Composición corporal ───────────────────────

export function bodyComposition(
  weightKg: number,
  bodyFatPct: number,
  range?: { lowPct: number; highPct: number },
): BodyComposition {
  assertPositiveFinite(weightKg, 'peso');
  if (!Number.isFinite(bodyFatPct) || bodyFatPct <= 0 || bodyFatPct >= 100) {
    throw new AnthropometryError('INVALID_INPUT', 'El % de grasa debe estar entre 0 y 100.');
  }
  const fatMassKg = (weightKg * bodyFatPct) / 100;
  const leanMassKg = weightKg - fatMassKg;
  const low = range?.lowPct ?? bodyFatPct;
  const high = range?.highPct ?? bodyFatPct;
  return {
    weightKg: round1(weightKg),
    bodyFatPct: round1(bodyFatPct),
    fatMassKg: round1(fatMassKg),
    leanMassKg: round1(leanMassKg),
    leanMassRangeKg: {
      min: round1(weightKg * (1 - high / 100)),
      max: round1(weightKg * (1 - low / 100)),
    },
  };
}

/** Masa libre de grasa (kg) sin redondeo, para cálculos internos. */
export function leanMassKg(weightKg: number, bodyFatPct: number): number {
  assertPositiveFinite(weightKg, 'peso');
  return weightKg * (1 - bodyFatPct / 100);
}

// ───────────────── Fórmula de la Marina de EE. UU. ─────────────────

export interface NavyInput {
  sex: BiologicalSex;
  heightCm: number;
  neckCm: number;
  /** Hombres: a la altura del ombligo. Mujeres: en la parte más estrecha. */
  waistCm: number;
  /** Obligatorio para mujeres: parte más ancha de los glúteos. */
  hipCm?: number | null;
}

/**
 * % graso según la fórmula de la Marina de EE. UU. en versión métrica
 * (Hodgdon & Beckett, 1984). Todas las medidas en centímetros.
 *
 *   Hombres: 495 / (1.0324 − 0.19077·log10(cintura − cuello) + 0.15456·log10(altura)) − 450
 *   Mujeres: 495 / (1.29579 − 0.35004·log10(cintura + cadera − cuello) + 0.22100·log10(altura)) − 450
 */
export function navyBodyFatPct(input: NavyInput): number {
  const { sex, heightCm, neckCm, waistCm, hipCm } = input;
  assertPositiveFinite(heightCm, 'altura');
  assertPositiveFinite(neckCm, 'cuello');
  assertPositiveFinite(waistCm, 'cintura');

  let pct: number;
  if (sex === 'male') {
    if (waistCm <= neckCm) {
      throw new AnthropometryError(
        'WAIST_NOT_GREATER_THAN_NECK',
        'La cintura debe ser mayor que el cuello para aplicar la fórmula.',
      );
    }
    pct =
      495 / (1.0324 - 0.19077 * Math.log10(waistCm - neckCm) + 0.15456 * Math.log10(heightCm)) -
      450;
  } else {
    if (hipCm == null) {
      throw new AnthropometryError('HIP_REQUIRED', 'Para mujeres la medida de cadera es obligatoria.');
    }
    assertPositiveFinite(hipCm, 'cadera');
    const girth = waistCm + hipCm - neckCm;
    if (girth <= 0) {
      throw new AnthropometryError(
        'WAIST_NOT_GREATER_THAN_NECK',
        'Cintura + cadera debe ser mayor que el cuello.',
      );
    }
    pct =
      495 / (1.29579 - 0.35004 * Math.log10(girth) + 0.221 * Math.log10(heightCm)) - 450;
  }

  assertPlausibleBodyFat(sex, pct, 'Fórmula Marina');
  return round1(pct);
}

export function estimateFromNavy(input: NavyInput): BodyFatEstimate {
  const pct = navyBodyFatPct(input);
  return buildEstimate(input.sex, 'navy', pct, METHOD_UNCERTAINTY.navy, 'Fórmula Marina EE. UU.');
}

// ───────────────────── Valor conocido por el usuario ─────────────────────

export const KNOWN_SOURCE_LABELS: Record<KnownBodyFatSource, string> = {
  dexa: 'DEXA',
  bod_pod: 'BodPod',
  hydrostatic: 'Pesaje hidrostático',
  caliper: 'Plicómetro',
  bioimpedance_scale: 'Báscula de bioimpedancia',
  other: 'Otra fuente',
};

export function estimateFromKnownValue(
  sex: BiologicalSex,
  bodyFatPct: number,
  source: KnownBodyFatSource,
): BodyFatEstimate {
  assertPlausibleBodyFat(sex, bodyFatPct, 'Valor introducido');
  return buildEstimate(
    sex,
    'known_value',
    bodyFatPct,
    METHOD_UNCERTAINTY.known[source],
    KNOWN_SOURCE_LABELS[source],
  );
}

// ─────────────────── Comparador visual de siluetas ───────────────────

export interface VisualReference {
  id: string;
  sex: BiologicalSex;
  minPct: number;
  maxPct: number;
  label: string;
  /** Rasgos visibles que ayudan al usuario a elegir. */
  cues: string;
  /** Nombre del recurso de imagen en assets/silhouettes (Fase 3). */
  asset: string;
}

export const VISUAL_REFERENCES: readonly VisualReference[] = [
  { id: 'm_06_09', sex: 'male', minPct: 6, maxPct: 9, label: '6–9 %', cues: 'Abdominales muy marcados, venas visibles en abdomen y brazos, separación muscular clara.', asset: 'male_06_09.png' },
  { id: 'm_10_14', sex: 'male', minPct: 10, maxPct: 14, label: '10–14 %', cues: 'Abdominales visibles con buena luz, hombros y brazos definidos.', asset: 'male_10_14.png' },
  { id: 'm_15_19', sex: 'male', minPct: 15, maxPct: 19, label: '15–19 %', cues: 'Contorno muscular visible pero abdomen sin marcar; ligera grasa en flancos.', asset: 'male_15_19.png' },
  { id: 'm_20_24', sex: 'male', minPct: 20, maxPct: 24, label: '20–24 %', cues: 'Abdomen suave, flancos ("michelines") evidentes, poca definición.', asset: 'male_20_24.png' },
  { id: 'm_25_29', sex: 'male', minPct: 25, maxPct: 29, label: '25–29 %', cues: 'Abdomen redondeado, cintura más ancha que el pecho al sentarse.', asset: 'male_25_29.png' },
  { id: 'm_30_34', sex: 'male', minPct: 30, maxPct: 34, label: '30–34 %', cues: 'Barriga prominente, grasa en pecho, espalda y cuello.', asset: 'male_30_34.png' },
  { id: 'm_35_45', sex: 'male', minPct: 35, maxPct: 45, label: '35 % o más', cues: 'Acumulación generalizada; cintura claramente mayor que cadera.', asset: 'male_35_45.png' },
  { id: 'f_14_17', sex: 'female', minPct: 14, maxPct: 17, label: '14–17 %', cues: 'Abdominales y músculos de piernas visibles, cadera y glúteos con poca grasa.', asset: 'female_14_17.png' },
  { id: 'f_18_22', sex: 'female', minPct: 18, maxPct: 22, label: '18–22 %', cues: 'Abdomen plano con algo de definición, brazos y piernas tonificados.', asset: 'female_18_22.png' },
  { id: 'f_23_27', sex: 'female', minPct: 23, maxPct: 27, label: '23–27 %', cues: 'Curvas suaves, abdomen plano sin definición, algo de grasa en cadera.', asset: 'female_23_27.png' },
  { id: 'f_28_32', sex: 'female', minPct: 28, maxPct: 32, label: '28–32 %', cues: 'Más volumen en cadera, muslos y brazos; abdomen ligeramente redondeado.', asset: 'female_28_32.png' },
  { id: 'f_33_37', sex: 'female', minPct: 33, maxPct: 37, label: '33–37 %', cues: 'Abdomen redondeado, grasa visible en espalda alta y brazos.', asset: 'female_33_37.png' },
  { id: 'f_38_42', sex: 'female', minPct: 38, maxPct: 42, label: '38–42 %', cues: 'Acumulación marcada en abdomen, cadera y muslos.', asset: 'female_38_42.png' },
  { id: 'f_43_50', sex: 'female', minPct: 43, maxPct: 50, label: '43 % o más', cues: 'Acumulación generalizada en tronco y extremidades.', asset: 'female_43_50.png' },
];

export function visualReferencesFor(sex: BiologicalSex): VisualReference[] {
  return VISUAL_REFERENCES.filter((r) => r.sex === sex);
}

export function estimateFromVisualReference(referenceId: string): BodyFatEstimate {
  const ref = VISUAL_REFERENCES.find((r) => r.id === referenceId);
  if (!ref) {
    throw new AnthropometryError('UNKNOWN_REFERENCE', `Referencia visual desconocida: ${referenceId}`);
  }
  const mid = (ref.minPct + ref.maxPct) / 2;
  // La incertidumbre cubre como mínimo medio rango y el error de autopercepción.
  const uncertainty = Math.max(METHOD_UNCERTAINTY.visualReference, (ref.maxPct - ref.minPct) / 2 + 1.5);
  return buildEstimate(ref.sex, 'visual_reference', mid, uncertainty, `Silueta ${ref.label}`);
}

// ───────────────────── Estimación por foto (silueta) ─────────────────────

/**
 * Entrada producida por el módulo de visión (Fase 3): a partir de la máscara
 * de segmentación y de los landmarks de MediaPipe Pose se miden, en píxeles,
 * los anchos frontales del cuerpo en tres alturas y la altura total.
 */
export interface SilhouetteMeasurements {
  sex: BiologicalSex;
  heightCm: number;
  /** Altura del cuerpo en la imagen, de la coronilla al talón (px). */
  bodyHeightPx: number;
  neckWidthPx: number;
  waistWidthPx: number;
  /** Profundidades laterales expresadas en la escala de la vista frontal. */
  depthsPx?: { waist: number; hip: number };
  /** Necesario para mujeres; recomendado para hombres. */
  hipWidthPx?: number | null;
  /**
   * Factores de calibración personales (medido/estimado) obtenidos cuando el
   * usuario introdujo medidas con cinta. 1 = sin calibrar.
   */
  calibration?: SilhouetteCalibration | null;
}

export interface SilhouetteCalibration {
  view?: 'front' | 'dual';
  neck: number;
  waist: number;
  hip: number;
}

export interface EstimatedCircumferences {
  neckCm: number;
  waistCm: number;
  hipCm: number | null;
}

/**
 * Relación profundidad/ancho (sección elíptica) usada para pasar del ancho
 * frontal a una circunferencia. Valores heurísticos medios de adultos; el
 * error principal del método está aquí, por eso se recomienda calibrar con
 * una medición con cinta (ver `computeSilhouetteCalibration`).
 */
export const DEPTH_TO_WIDTH_RATIO: Record<BiologicalSex, { neck: number; waist: number; hip: number }> = {
  male: { neck: 0.95, waist: 0.78, hip: 0.72 },
  female: { neck: 0.95, waist: 0.74, hip: 0.75 },
};

/** Perímetro de una elipse (aproximación de Ramanujan). */
export function ellipsePerimeter(widthCm: number, depthCm: number): number {
  const a = widthCm / 2;
  const b = depthCm / 2;
  return Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}

export function circumferencesFromSilhouette(m: SilhouetteMeasurements): EstimatedCircumferences {
  assertPositiveFinite(m.heightCm, 'altura');
  assertPositiveFinite(m.bodyHeightPx, 'altura en píxeles');
  assertPositiveFinite(m.neckWidthPx, 'ancho de cuello');
  assertPositiveFinite(m.waistWidthPx, 'ancho de cintura');

  const cmPerPx = m.heightCm / m.bodyHeightPx;
  const ratios = DEPTH_TO_WIDTH_RATIO[m.sex];
  const cal = m.calibration ?? { neck: 1, waist: 1, hip: 1 };

  const toCirc = (widthPx: number, ratio: number, factor: number, depthPx?: number): number => {
    if (depthPx != null) assertPositiveFinite(depthPx, 'profundidad');
    const widthCm = widthPx * cmPerPx;
    return ellipsePerimeter(widthCm, depthPx == null ? widthCm * ratio : depthPx * cmPerPx) * factor;
  };

  const hipCm =
    m.hipWidthPx != null && m.hipWidthPx > 0 ? round1(toCirc(m.hipWidthPx, ratios.hip, cal.hip, m.depthsPx?.hip)) : null;

  return {
    neckCm: round1(toCirc(m.neckWidthPx, ratios.neck, cal.neck)),
    waistCm: round1(toCirc(m.waistWidthPx, ratios.waist, cal.waist, m.depthsPx?.waist)),
    hipCm,
  };
}

/**
 * Calcula factores de calibración comparando circunferencias estimadas por
 * foto con las medidas reales de cinta tomadas el mismo día. Se acotan a
 * ±25 % para evitar que una medición errónea arruine estimaciones futuras.
 */
export function computeSilhouetteCalibration(
  estimated: EstimatedCircumferences,
  measured: { neckCm: number; waistCm: number; hipCm?: number | null },
): SilhouetteCalibration {
  const clampFactor = (f: number): number => Math.min(1.25, Math.max(0.75, f));
  const factor = (real: number | null | undefined, est: number | null): number =>
    real != null && real > 0 && est != null && est > 0 ? clampFactor(real / est) : 1;
  return {
    neck: Math.round(factor(measured.neckCm, estimated.neckCm) * 1000) / 1000,
    waist: Math.round(factor(measured.waistCm, estimated.waistCm) * 1000) / 1000,
    hip: Math.round(factor(measured.hipCm, estimated.hipCm) * 1000) / 1000,
  };
}

export function estimateFromSilhouette(m: SilhouetteMeasurements): BodyFatEstimate & {
  circumferences: EstimatedCircumferences;
} {
  const circumferences = circumferencesFromSilhouette(m);
  if (m.sex === 'female' && circumferences.hipCm == null) {
    throw new AnthropometryError(
      'HIP_REQUIRED',
      'No se detectó la cadera en la foto. Asegúrate de que el cuerpo completo sea visible.',
    );
  }
  const pct = navyBodyFatPct({
    sex: m.sex,
    heightCm: m.heightCm,
    neckCm: circumferences.neckCm,
    waistCm: circumferences.waistCm,
    hipCm: circumferences.hipCm,
  });
  const isCalibrated =
    m.calibration != null &&
    (m.calibration.neck !== 1 || m.calibration.waist !== 1 || m.calibration.hip !== 1);
  const uncertainty = isCalibrated
    ? METHOD_UNCERTAINTY.photoCalibrated
    : METHOD_UNCERTAINTY.photoUncalibrated;
  return {
    ...buildEstimate(
      m.sex,
      'photo',
      pct,
      uncertainty,
      isCalibrated ? 'Foto (calibrada con cinta)' : 'Foto (sin calibrar)',
    ),
    circumferences,
  };
}

// ───────────────────── Combinación de estimaciones ─────────────────────

/**
 * Combina varias estimaciones por media ponderada de varianza inversa.
 * Una medición precisa (DEXA, ±2) pesa mucho más que una silueta (±4–6).
 * La incertidumbre resultante nunca baja de 1.5 puntos.
 */
export function combineEstimates(
  sex: BiologicalSex,
  estimates: readonly BodyFatEstimate[],
): BodyFatEstimate & { sources: BodyFatEstimate['method'][] } {
  if (estimates.length === 0) {
    throw new AnthropometryError('NO_ESTIMATES', 'No hay estimaciones para combinar.');
  }
  if (estimates.length === 1) {
    const only = estimates[0]!;
    return { ...only, sources: [only.method] };
  }
  let weightSum = 0;
  let weightedPct = 0;
  for (const e of estimates) {
    const w = 1 / (e.uncertaintyPct * e.uncertaintyPct);
    weightSum += w;
    weightedPct += w * e.bodyFatPct;
  }
  const mean = weightedPct / weightSum;
  const sigma = Math.max(1.5, Math.sqrt(1 / weightSum));
  // El método dominante es el de menor incertidumbre.
  const dominant = [...estimates].sort((a, b) => a.uncertaintyPct - b.uncertaintyPct)[0]!;
  return {
    ...buildEstimate(sex, dominant.method, mean, round1(sigma), 'Combinación de métodos'),
    sources: estimates.map((e) => e.method),
  };
}
