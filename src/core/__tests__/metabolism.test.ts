import { addDays } from '../dateUtils';
import {
  calculateBMR,
  calculateMacros,
  calculateTDEE,
  computeEnergyPlan,
  evaluateWeeklyAdjustment,
  initialCalorieTarget,
  katchMcArdle,
  mifflinStJeor,
} from '../metabolism';
import type { WeightLog } from '../types';

describe('TMB', () => {
  test('Mifflin-St Jeor hombre 80 kg / 180 cm / 30 años = 1780', () => {
    expect(mifflinStJeor({ sex: 'male', weightKg: 80, heightCm: 180, age: 30 })).toBe(1780);
  });

  test('Mifflin-St Jeor mujer 60 kg / 165 cm / 25 años = 1345.3', () => {
    expect(mifflinStJeor({ sex: 'female', weightKg: 60, heightCm: 165, age: 25 })).toBeCloseTo(1345.3, 1);
  });

  test('Katch-McArdle con 68 kg de masa magra = 1838.8', () => {
    expect(katchMcArdle(68)).toBeCloseTo(1838.8, 1);
  });

  test('usa Katch-McArdle cuando hay % graso', () => {
    const r = calculateBMR({
      sex: 'male', age: 30, heightCm: 180, weightKg: 80,
      activityLevel: 'moderate', goal: 'cut', bodyFatPct: 15,
    });
    expect(r.formula).toBe('katch_mcardle');
    expect(r.bmr).toBeCloseTo(1838.8, 1);
  });

  test('TDEE moderado = TMB × 1.55', () => {
    expect(calculateTDEE(1780, 'moderate')).toBe(2759);
  });
});

describe('Meta calórica inicial', () => {
  test('definición: déficit para −0.75 %/semana', () => {
    const r = initialCalorieTarget({ tdee: 2759, bmr: 1780, goal: 'cut', weightKg: 80, sex: 'male' });
    // 80 kg × 0.75 % = 0.6 kg/sem × 7700 / 7 = 660 kcal/día
    expect(r.targetKcal).toBe(2100);
  });

  test('nunca baja del mínimo seguro', () => {
    const r = initialCalorieTarget({ tdee: 1500, bmr: 1250, goal: 'cut', weightKg: 55, sex: 'female' });
    expect(r.targetKcal).toBe(r.floor);
    expect(r.floor).toBe(1250);
  });

  test('volumen limitado a +15 % del TDEE', () => {
    const r = initialCalorieTarget({ tdee: 2000, bmr: 1400, goal: 'bulk', weightKg: 120, sex: 'male' });
    expect(r.targetKcal).toBe(2300);
  });
});

describe('Macros', () => {
  test('cuadran con las calorías y respetan g/kg', () => {
    const m = calculateMacros({ targetKcal: 2100, weightKg: 80, heightCm: 180, goal: 'cut' });
    expect(m.proteinG).toBe(176); // 2.2 g/kg
    expect(m.fatG).toBe(64); // 0.8 g/kg
    expect(Math.abs(m.kcal - 2100)).toBeLessThanOrEqual(10);
    expect(m.proteinPct + m.carbsPct + m.fatPct).toBeCloseTo(100, 0);
  });

  test('usa masa magra cuando hay % graso', () => {
    const m = calculateMacros({ targetKcal: 2100, weightKg: 80, heightCm: 180, goal: 'cut', bodyFatPct: 15 });
    expect(m.referenceBasis).toBe('lean_mass');
    expect(m.proteinG).toBe(177); // 68 kg × 2.6
  });

  test('usa peso ajustado con IMC > 30', () => {
    const m = calculateMacros({ targetKcal: 2400, weightKg: 130, heightCm: 175, goal: 'cut' });
    expect(m.referenceBasis).toBe('adjusted_body_weight');
    expect(m.proteinG).toBeLessThan(130 * 2.2);
  });

  test('con pocas calorías recorta grasa/proteína y avisa', () => {
    const m = calculateMacros({ targetKcal: 1200, weightKg: 75, heightCm: 160, goal: 'cut' });
    expect(m.carbsG).toBeGreaterThanOrEqual(50);
    expect(m.warnings.length).toBeGreaterThan(0);
  });
});

describe('Plan completo', () => {
  test('genera explicación y respeta meta ajustada', () => {
    const plan = computeEnergyPlan(
      { sex: 'male', age: 30, heightCm: 180, weightKg: 80, activityLevel: 'moderate', goal: 'cut' },
      { currentTargetKcal: 1950 },
    );
    expect(plan.targetKcal).toBe(1950);
    expect(plan.explanation.length).toBeGreaterThanOrEqual(3);
  });
});

/** Genera 14 días de pesajes: semana anterior a `prevKg`, semana actual a `currKg`. */
function twoWeeks(ref: string, prevKg: number, currKg: number, daysPerWeek = 7): WeightLog[] {
  const logs: WeightLog[] = [];
  for (let i = 0; i < daysPerWeek; i++) {
    logs.push({ date: addDays(ref, -13 + i), weightKg: prevKg });
    logs.push({ date: addDays(ref, -6 + i), weightKg: currKg });
  }
  return logs;
}

describe('Regulación semanal', () => {
  const ref = '2026-11-29';
  const common = { currentTargetKcal: 2100, referenceDate: ref, tdee: 2759, calorieFloor: 1780 };

  test('definición estancada → −150 kcal', () => {
    const r = evaluateWeeklyAdjustment({ ...common, goal: 'cut', logs: twoWeeks(ref, 80, 79.9) });
    expect(r.status).toBe('above_range');
    expect(r.newTargetKcal).toBe(1950);
    expect(r.reason).toContain('bajamos');
  });

  test('definición demasiado rápida → +150 kcal', () => {
    const r = evaluateWeeklyAdjustment({ ...common, goal: 'cut', logs: twoWeeks(ref, 80, 78.9) });
    expect(r.status).toBe('below_range');
    expect(r.newTargetKcal).toBe(2250);
  });

  test('definición en ritmo → sin cambios', () => {
    const r = evaluateWeeklyAdjustment({ ...common, goal: 'cut', logs: twoWeeks(ref, 80, 79.4) });
    expect(r.status).toBe('on_track');
    expect(r.adjusted).toBe(false);
  });

  test('volumen sin ganancia → +150 kcal', () => {
    const r = evaluateWeeklyAdjustment({ ...common, currentTargetKcal: 3000, goal: 'bulk', logs: twoWeeks(ref, 80, 80) });
    expect(r.status).toBe('below_range');
    expect(r.newTargetKcal).toBe(3150);
  });

  test('respeta el mínimo seguro', () => {
    const r = evaluateWeeklyAdjustment({ ...common, currentTargetKcal: 1800, goal: 'cut', logs: twoWeeks(ref, 80, 80) });
    expect(r.newTargetKcal).toBe(1780);
    expect(r.deltaKcal).toBe(-20);
  });

  test('pocos pesajes → no ajusta', () => {
    const r = evaluateWeeklyAdjustment({ ...common, goal: 'cut', logs: twoWeeks(ref, 80, 80, 3) });
    expect(r.status).toBe('insufficient_data');
  });

  test('objetivo reciente → espera dos semanas completas', () => {
    const r = evaluateWeeklyAdjustment({
      ...common, goal: 'cut', logs: twoWeeks(ref, 80, 80), goalStartDate: addDays(ref, -10),
    });
    expect(r.status).toBe('goal_too_recent');
  });

  test('ajuste reciente → periodo de espera', () => {
    const r = evaluateWeeklyAdjustment({
      ...common, goal: 'cut', logs: twoWeeks(ref, 80, 80), lastAdjustmentDate: addDays(ref, -3),
    });
    expect(r.status).toBe('cooldown');
  });

  test('promedia varios pesajes del mismo día', () => {
    const logs = twoWeeks(ref, 80, 79.4);
    logs.push({ date: ref, weightKg: 81 }); // segundo pesaje de hoy
    const r = evaluateWeeklyAdjustment({ ...common, goal: 'cut', logs });
    expect(r.currentWindow.logs).toBe(7);
  });
});
