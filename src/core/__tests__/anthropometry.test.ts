import {
  AnthropometryError,
  bmi,
  bodyComposition,
  circumferencesFromSilhouette,
  combineEstimates,
  computeSilhouetteCalibration,
  estimateFromKnownValue,
  estimateFromSilhouette,
  estimateFromVisualReference,
  navyBodyFatPct,
  visualReferencesFor,
} from '../anthropometry';

describe('Fórmula Marina EE. UU.', () => {
  test('hombre 180 cm, cuello 38, cintura 85 ≈ 16.1 %', () => {
    // Coincide con la versión en pulgadas: 86.010·log(abd−cuello) − 70.041·log(alt) + 36.76 ≈ 16.1
    expect(navyBodyFatPct({ sex: 'male', heightCm: 180, neckCm: 38, waistCm: 85 })).toBeCloseTo(16.1, 1);
  });

  test('mujer 165 cm, cuello 32, cintura 70, cadera 95 ≈ 24.9 %', () => {
    expect(
      navyBodyFatPct({ sex: 'female', heightCm: 165, neckCm: 32, waistCm: 70, hipCm: 95 }),
    ).toBeCloseTo(24.9, 1);
  });

  test('exige cadera en mujeres', () => {
    expect(() => navyBodyFatPct({ sex: 'female', heightCm: 165, neckCm: 32, waistCm: 70 })).toThrow(
      AnthropometryError,
    );
  });

  test('rechaza cintura ≤ cuello', () => {
    expect(() => navyBodyFatPct({ sex: 'male', heightCm: 180, neckCm: 40, waistCm: 40 })).toThrow(
      AnthropometryError,
    );
  });

  test('rechaza resultados fuera de rango plausible (medidas en pulgadas por error)', () => {
    expect(() => navyBodyFatPct({ sex: 'male', heightCm: 180, neckCm: 15, waistCm: 33 })).toThrow(
      AnthropometryError,
    );
  });
});

describe('Composición corporal', () => {
  test('80 kg al 20 % → 16 kg grasa, 64 kg magra', () => {
    const c = bodyComposition(80, 20, { lowPct: 17, highPct: 23 });
    expect(c.fatMassKg).toBe(16);
    expect(c.leanMassKg).toBe(64);
    expect(c.leanMassRangeKg).toEqual({ min: 61.6, max: 66.4 });
  });

  test('IMC', () => {
    expect(bmi(80, 180)).toBe(24.7);
  });
});

describe('Estimaciones manuales', () => {
  test('referencia visual devuelve punto medio y rango', () => {
    const e = estimateFromVisualReference('m_15_19');
    expect(e.bodyFatPct).toBe(17);
    expect(e.lowPct).toBeLessThanOrEqual(15);
    expect(e.highPct).toBeGreaterThanOrEqual(19);
  });

  test('cada sexo tiene 7 siluetas', () => {
    expect(visualReferencesFor('male')).toHaveLength(7);
    expect(visualReferencesFor('female')).toHaveLength(7);
  });

  test('valor conocido de DEXA tiene incertidumbre baja', () => {
    expect(estimateFromKnownValue('male', 18, 'dexa').uncertaintyPct).toBe(2);
  });
});

describe('Silueta por foto', () => {
  const base = {
    sex: 'male' as const,
    heightCm: 180,
    bodyHeightPx: 1800, // 0.1 cm/px
    neckWidthPx: 125,
    waistWidthPx: 310,
    hipWidthPx: 340,
  };

  test('convierte anchos en circunferencias plausibles', () => {
    const c = circumferencesFromSilhouette(base);
    expect(c.neckCm).toBeGreaterThan(35);
    expect(c.neckCm).toBeLessThan(42);
    expect(c.waistCm).toBeGreaterThan(80);
    expect(c.waistCm).toBeLessThan(95);
  });

  test('la calibración con cinta reduce la incertidumbre', () => {
    const uncal = estimateFromSilhouette(base);
    const cal = computeSilhouetteCalibration(uncal.circumferences, { neckCm: 39, waistCm: 88 });
    const calibrated = estimateFromSilhouette({ ...base, calibration: cal });
    expect(calibrated.uncertaintyPct).toBeLessThan(uncal.uncertaintyPct);
    expect(calibrated.circumferences.waistCm).toBeCloseTo(88, 0);
  });
});

describe('Combinación por varianza inversa', () => {
  test('DEXA domina sobre la silueta visual', () => {
    const dexa = estimateFromKnownValue('male', 15, 'dexa');
    const visual = estimateFromVisualReference('m_20_24');
    const combined = combineEstimates('male', [dexa, visual]);
    expect(combined.bodyFatPct).toBeGreaterThan(15);
    expect(combined.bodyFatPct).toBeLessThan(17.5);
    expect(combined.method).toBe('known_value');
  });
});
