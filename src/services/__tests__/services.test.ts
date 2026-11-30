import { addDays } from '../../core/dateUtils';
import { createInitializedDb } from '../../db/testing/testDb';
import { getProfile, listAdjustments, upsertWeight } from '../../db/repositories';
import { loadDashboard } from '../dashboardService';
import { changeGoal, completeOnboarding, loadPlanContext, logWeight, projectBodyFat, type OnboardingInput } from '../planService';
import { runWeeklyRegulationIfDue } from '../weeklyRegulation';

const START = '2026-11-01';

const onboarding: OnboardingInput = {
  sex: 'male',
  age: 30,
  heightCm: 180,
  weightKg: 80,
  activityLevel: 'moderate',
  goal: 'cut',
  bodyFat: null,
};

describe('Onboarding', () => {
  test('crea perfil, peso y plan', async () => {
    const db = await createInitializedDb();
    const plan = await completeOnboarding(db, onboarding, START);
    const profile = await getProfile(db);
    expect(profile?.onboardingDone).toBe(true);
    expect(profile?.targetKcal).toBe(plan.targetKcal);
    expect(profile?.birthDate).toBe('1996-11-01');
    expect(plan.targetKcal).toBe(2100);
  });

  test('con % graso usa Katch-McArdle y guarda la evaluación', async () => {
    const db = await createInitializedDb();
    await completeOnboarding(
      db,
      {
        ...onboarding,
        bodyFat: {
          estimate: { method: 'navy', bodyFatPct: 15, lowPct: 11.5, highPct: 18.5, uncertaintyPct: 3.5 },
          neckCm: 38, waistCm: 82,
        },
      },
      START,
    );
    const ctx = await loadPlanContext(db, START);
    expect(ctx?.plan.bmrFormula).toBe('katch_mcardle');
    expect(ctx?.assessment?.waistCm).toBe(82);
  });
});

describe('Plan', () => {
  test('registrar peso conserva la meta ajustada', async () => {
    const db = await createInitializedDb();
    await completeOnboarding(db, onboarding, START);
    await db.user_profile.update(1, { target_kcal: 1950 });
    await logWeight(db, '2026-11-02', 79.5, '2026-11-02');
    expect((await getProfile(db))?.targetKcal).toBe(1950);
  });

  test('cambiar el objetivo reinicia meta y fecha de inicio', async () => {
    const db = await createInitializedDb();
    await completeOnboarding(db, onboarding, START);
    await changeGoal(db, 'bulk', '2026-11-10');
    const p = await getProfile(db);
    expect(p?.goal).toBe('bulk');
    expect(p?.goalStartedOn).toBe('2026-11-10');
    expect(p?.targetKcal).toBeGreaterThan(2759);
  });

  test('proyecta el % graso con masa magra constante', () => {
    const a = { leanMassKg: 68 } as Parameters<typeof projectBodyFat>[0];
    expect(projectBodyFat(a, 76, 'male')).toBeCloseTo(10.5, 1);
  });
});

describe('Regulación semanal', () => {
  async function dbWithTwoWeeks(prevKg: number, currKg: number, today: string) {
    const db = await createInitializedDb();
    await completeOnboarding(db, onboarding, START);
    for (let i = 0; i < 7; i++) {
      await upsertWeight(db, addDays(today, -13 + i), prevKg);
      await upsertWeight(db, addDays(today, -6 + i), currKg);
    }
    return db;
  }

  test('estancado en definición → baja 150 kcal y guarda el historial', async () => {
    const today = '2026-11-29';
    const db = await dbWithTwoWeeks(80, 79.9, today);
    const check = await runWeeklyRegulationIfDue(db, today);
    expect(check.result?.status).toBe('above_range');
    const p = await getProfile(db);
    expect(p?.targetKcal).toBe(1950);
    expect(p?.lastAdjustmentOn).toBe(today);
    expect(await listAdjustments(db)).toHaveLength(1);
  });

  test('no vuelve a evaluar antes de 7 días', async () => {
    const today = '2026-11-29';
    const db = await dbWithTwoWeeks(80, 79.9, today);
    await runWeeklyRegulationIfDue(db, today);
    const again = await runWeeklyRegulationIfDue(db, addDays(today, 3));
    expect(again.result).toBeNull();
    expect(again.nextCheckInDays).toBe(4);
    expect(await listAdjustments(db)).toHaveLength(1);
  });

  test('sin datos suficientes informa pero no guarda', async () => {
    const db = await createInitializedDb();
    await completeOnboarding(db, onboarding, START);
    const check = await runWeeklyRegulationIfDue(db, '2026-11-29');
    expect(check.result?.status).toBe('insufficient_data');
    expect(await listAdjustments(db)).toHaveLength(0);
  });

  test('desactivada por el usuario no hace nada', async () => {
    const today = '2026-11-29';
    const db = await dbWithTwoWeeks(80, 79.9, today);
    await db.user_profile.update(1, { auto_adjust: 0 });
    const check = await runWeeklyRegulationIfDue(db, today);
    expect(check.autoAdjustEnabled).toBe(false);
    expect((await getProfile(db))?.targetKcal).toBe(2100);
  });
});

describe('Dashboard', () => {
  test('carga plan, totales y promedios', async () => {
    const today = '2026-11-29';
    const db = await createInitializedDb();
    await completeOnboarding(db, onboarding, START);
    for (let i = 0; i < 14; i++) await upsertWeight(db, addDays(today, -13 + i), i < 7 ? 80 : 79.4);
    const data = await loadDashboard(db, today);
    expect(data?.weekAvgKg).toBe(79.4);
    expect(data?.weekAvgDeltaKg).toBe(-0.6);
    expect(data?.todayWeightKg).toBe(79.4);
    expect(data?.weekly.result?.status).toBe('on_track');
  });
});
