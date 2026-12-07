import { bmiBand, bmiEstimate, bodyFatBand, deurenbergBodyFat, recommend, waistToHeightBand } from '../insights';

describe('Interpretación corporal', () => {
  test('Deurenberg estima el % graso con IMC, edad y sexo', () => {
    expect(deurenbergBodyFat(25.5, 30, 'male')).toBeCloseTo(21.3, 1);
    expect(deurenbergBodyFat(22, 30, 'female')).toBeCloseTo(27.9, 1);
    const e = bmiEstimate({ sex: 'male', age: 30, heightCm: 175, weightKg: 78 });
    expect(e.lowPct).toBeLessThan(e.bodyFatPct);
    expect(e.highPct).toBeGreaterThan(e.bodyFatPct);
  });

  test('categorías de % graso, IMC y cintura/altura', () => {
    expect(bodyFatBand(12, 'male').label).toBe('Atlético');
    expect(bodyFatBand(22, 'male').label).toBe('Promedio');
    expect(bodyFatBand(20, 'female').label).toBe('Atlético');
    expect(bodyFatBand(35, 'female').label).toBe('Elevado');
    expect(bmiBand(23).label).toBe('Normal');
    expect(bmiBand(31).label).toBe('Obesidad');
    expect(waistToHeightBand(84 / 175).label).toBe('Saludable');
    expect(waistToHeightBand(100 / 170).label).toBe('Riesgo aumentado');
  });

  test('recomienda definición, mantenimiento o volumen según la composición', () => {
    const cut = recommend({ sex: 'male', heightCm: 175, weightKg: 90, bodyFatPct: 26 });
    expect(cut.goal).toBe('cut');
    expect(cut.deltaKg).toBeLessThan(0);
    expect(cut.weeks?.min).toBeGreaterThan(0);
    expect(cut.targetWeight.min).toBeLessThan(cut.targetWeight.max);

    expect(recommend({ sex: 'male', heightCm: 175, weightKg: 72, bodyFatPct: 15 }).goal).toBe('maintain');
    expect(recommend({ sex: 'male', heightCm: 180, weightKg: 70, bodyFatPct: 9 }).goal).toBe('bulk');
    // IMC bajo: siempre ganar peso, y nunca un peso objetivo con IMC < 18,5.
    const thin = recommend({ sex: 'female', heightCm: 165, weightKg: 48, bodyFatPct: 24 });
    expect(thin.goal).toBe('bulk');
    expect(thin.targetWeight.min).toBeGreaterThanOrEqual(50.3);
  });
});
