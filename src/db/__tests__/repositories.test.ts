import { SCHEMA_VERSION } from '../db';
import { DISHES } from '../../data/dishes';
import { seedDishCatalog } from '../../services/estimateFoods';
import { seedFoodCatalog } from '../seed';
import {
  addBodyAssessment,
  addMeal,
  getActiveAssessment,
  getDailyTotals,
  getLatestWeight,
  getMealsForDate,
  getProfile,
  markFoodUsed,
  saveNewProfile,
  searchFoods,
  setFavorite,
  updateProfile,
  upsertWeight,
  insertFood,
} from '../repositories';
import { createInitializedDb } from '../testing/testDb';

const assessment = (pct: number) => ({
  date: '2026-11-29',
  method: 'navy' as const,
  bodyFatPct: pct,
  lowPct: pct - 3.5,
  highPct: pct + 3.5,
  uncertaintyPct: 3.5,
  weightKg: 80,
  leanMassKg: 80 * (1 - pct / 100),
  fatMassKg: 80 * (pct / 100),
});

describe('Inicialización', () => {
  test('migra a la versión actual y siembra 20 alimentos una sola vez', async () => {
    const db = await createInitializedDb();
    expect(db.verno).toBe(SCHEMA_VERSION);
    expect(await searchFoods(db, '', 1000)).toHaveLength(20 + DISHES.length);
    expect(await seedFoodCatalog(db)).toBe(0);
    expect(await seedDishCatalog(db)).toBe(0);
  });
});

describe('Catálogo de alimentos', () => {
  test('búsqueda sin tildes, por varias palabras y con prioridad al inicio', async () => {
    const db = await createInitializedDb();
    expect((await searchFoods(db, 'FREJOL'))[0]?.name).toBe('Fréjoles / frijoles negros cocidos');
    expect(await searchFoods(db, 'pollo cocida')).toHaveLength(1);
    expect((await searchFoods(db, 'huevo'))[0]?.name).toBe('Huevo entero');
    expect(await searchFoods(db, 'zzqq')).toHaveLength(0);
    // Los símbolos se descartan al normalizar: "%" equivale a una búsqueda vacía.
    expect(await searchFoods(db, '%', 1000)).toHaveLength(20 + DISHES.length);
  });

  test('favoritos y usados aparecen primero sin búsqueda', async () => {
    const db = await createInitializedDb();
    const avena = (await searchFoods(db, 'avena'))[0]!;
    const atun = (await searchFoods(db, 'atun'))[0]!;
    await setFavorite(db, avena.id, true);
    await markFoodUsed(db, atun.id);
    const list = await searchFoods(db, '');
    expect(list[0]?.id).toBe(avena.id);
    expect(list[1]?.id).toBe(atun.id);
  });

  test('las porciones se leen desde JSON', async () => {
    const db = await createInitializedDb();
    const huevo = (await searchFoods(db, 'huevo entero'))[0]!;
    expect(huevo.portions[0]).toEqual({ label: '1 unidad grande', grams: 50 });
  });

  test('rechaza alimentos con macros imposibles', async () => {
    const db = await createInitializedDb();
    await expect(
      insertFood(db, { name: 'X', source: 'user', kcal100g: 100, protein100g: 80, carbs100g: 50, fat100g: 0 }),
    ).rejects.toThrow();
  });
});

describe('Peso', () => {
  test('un registro por día (corrige en lugar de duplicar)', async () => {
    const db = await createInitializedDb();
    await upsertWeight(db, '2026-11-28', 80.4);
    await upsertWeight(db, '2026-11-29', 80.2);
    await upsertWeight(db, '2026-11-29', 79.9);
    expect((await getLatestWeight(db))?.weightKg).toBe(79.9);
    expect((await getLatestWeight(db, '2026-11-28'))?.weightKg).toBe(80.4);
  });

  test('rechaza pesos fuera de rango', async () => {
    const db = await createInitializedDb();
    await expect(upsertWeight(db, '2026-11-29', 10)).rejects.toThrow();
  });
});

describe('Restricciones (equivalentes a CHECK/UNIQUE de SQL)', () => {
  test('no permite dos alimentos con el mismo código de barras', async () => {
    const db = await createInitializedDb();
    const f = { name: 'X', source: 'user' as const, kcal100g: 100, protein100g: 1, carbs100g: 1, fat100g: 1, barcode: '96385074' };
    await insertFood(db, f);
    await expect(insertFood(db, f)).rejects.toThrow();
  });
});

describe('Comidas', () => {
  test('suma los totales del día', async () => {
    const db = await createInitializedDb();
    const base = { date: '2026-11-29', foodId: null, grams: 100, entryMethod: 'manual' as const };
    await addMeal(db, { ...base, mealType: 'lunch', foodName: 'A', kcal: 300, proteinG: 30, carbsG: 20, fatG: 10 });
    await addMeal(db, { ...base, mealType: 'breakfast', foodName: 'B', kcal: 200, proteinG: 10, carbsG: 30, fatG: 5 });
    const totals = await getDailyTotals(db, '2026-11-29');
    expect(totals).toEqual({ kcal: 500, proteinG: 40, carbsG: 50, fatG: 15, entries: 2 });
    const meals = await getMealsForDate(db, '2026-11-29');
    expect(meals[0]?.mealType).toBe('breakfast');
  });
});

describe('Evaluaciones corporales', () => {
  test('solo una evaluación activa', async () => {
    const db = await createInitializedDb();
    await addBodyAssessment(db, assessment(20));
    await addBodyAssessment(db, assessment(18));
    expect((await getActiveAssessment(db))?.bodyFatPct).toBe(18);
    expect(await db.body_assessments.count()).toBe(2);
    expect(await db.body_assessments.where('is_active').equals(1).count()).toBe(1);
  });
});

describe('Perfil', () => {
  test('crear y actualizar con parches parciales', async () => {
    const db = await createInitializedDb();
    await saveNewProfile(db, {
      sex: 'female', birthDate: '1995-03-01', heightCm: 165, activityLevel: 'light', goal: 'cut',
      goalStartedOn: '2026-11-01',
    });
    await updateProfile(db, { targetKcal: 1700, autoAdjust: false, onboardingDone: true });
    const p = await getProfile(db);
    expect(p?.targetKcal).toBe(1700);
    expect(p?.autoAdjust).toBe(false);
    expect(p?.onboardingDone).toBe(true);
    expect(p?.goal).toBe('cut');
  });
});
