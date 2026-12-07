import { getActiveAssessment, getLatestCalibration, getProfile, searchFoods } from '../../db/repositories';
import type { NewFood } from '../../db/repositories/foodRepo';
import { createInitializedDb } from '../../db/testing/testDb';
import { computeManualEstimate, EMPTY_MANUAL_FORM } from '../../features/body/manualEstimate';
import { getCombinedSuggestion, saveBodyEstimate, saveCombinedEstimate } from '../bodyService';
import { lookupBarcode, matchPredictions } from '../foodLookup';
import { OffError } from '../openFoodFacts';
import { completeOnboarding, loadPlanContext } from '../planService';

const TODAY = '2026-11-29';
const product: NewFood = {
  name: 'Crema de avellanas', brand: 'X', barcode: '3017620422003', source: 'open_food_facts',
  kcal100g: 539, protein100g: 6.3, carbs100g: 57.5, fat100g: 30.9, portions: [{ label: '1 porción', grams: 15 }],
};

describe('Código de barras', () => {
  test('consulta Open Food Facts una vez y luego funciona sin conexión', async () => {
    const db = await createInitializedDb();
    let calls = 0;
    const fetcher = async () => {
      calls++;
      return product;
    };
    const first = await lookupBarcode(db, '3017620422003', fetcher);
    expect(first.status).toBe('found');
    if (first.status === 'found') expect(first.source).toBe('open_food_facts');
    const second = await lookupBarcode(db, '3017620422003', async () => {
      throw new OffError('NETWORK', 'sin red');
    });
    expect(second.status).toBe('found');
    if (second.status === 'found') expect(second.source).toBe('local');
    expect(calls).toBe(1);
  });

  test('producto inexistente ofrece crearlo', async () => {
    const db = await createInitializedDb();
    const r = await lookupBarcode(db, '96385074', async () => {
      throw new OffError('NOT_FOUND', 'No está');
    });
    expect(r.status).toBe('not_found');
    if (r.status !== 'found') expect(r.canCreate).toBe(true);
  });

  test('código inválido no consulta la red', async () => {
    const db = await createInitializedDb();
    const r = await lookupBarcode(db, '1234567', async () => product);
    expect(r.status).toBe('error');
  });
});

describe('Sugerencias del clasificador', () => {
  test('relaciona etiquetas en inglés con el catálogo en español', async () => {
    const db = await createInitializedDb();
    const s = await matchPredictions(db, [
      { index: 1, label: 'Grilled chicken breast', score: 0.6 },
      { index: 2, label: 'Steamed rice', score: 0.2 },
      { index: 3, label: 'Tiramisu', score: 0.1 },
    ]);
    expect(s[0]?.match?.name).toBe('Pechuga de pollo cocida (sin piel)');
    expect(s[1]?.match?.name).toBe('Arroz blanco cocido');
    // Los platos preparados también están en el catálogo.
    expect(s[2]?.match?.name).toBe('Mousse / postre frío');
  });
});

describe('Evaluaciones corporales', () => {
  async function setup() {
    const db = await createInitializedDb();
    await completeOnboarding(
      db,
      { sex: 'male', age: 30, heightCm: 180, weightKg: 80, activityLevel: 'moderate', goal: 'cut', bodyFat: null },
      TODAY,
    );
    return db;
  }

  test('guardar una evaluación activa cambia la TMB a Katch-McArdle', async () => {
    const db = await setup();
    const { value } = computeManualEstimate('tape', { ...EMPTY_MANUAL_FORM, neck: '38', waist: '85' }, 'male', 180);
    await saveBodyEstimate(db, value!.estimate, { neckCm: 38, waistCm: 85 }, TODAY);
    const ctx = await loadPlanContext(db, TODAY);
    expect(ctx?.plan.bmrFormula).toBe('katch_mcardle');
    expect((await getActiveAssessment(db))?.bodyFatPct).toBeCloseTo(16.1, 1);
    expect((await getProfile(db))?.targetKcal).toBe(2100); // conserva la meta
  });

  test('una medición con cinta junto a una foto calibra las fotos futuras', async () => {
    const db = await setup();
    await saveBodyEstimate(
      db,
      { method: 'photo', bodyFatPct: 18, lowPct: 12, highPct: 24, uncertaintyPct: 6 },
      { neckCm: 36, waistCm: 80, hipCm: 95 },
      TODAY,
    );
    await saveBodyEstimate(
      db,
      { method: 'navy', bodyFatPct: 16.1, lowPct: 12.6, highPct: 19.6, uncertaintyPct: 3.5 },
      { neckCm: 38, waistCm: 85 },
      TODAY,
    );
    const cal = await getLatestCalibration(db);
    expect(cal?.neck).toBeCloseTo(38 / 36, 2);
    expect(cal?.waist).toBeCloseTo(85 / 80, 2);
    expect(cal?.hip).toBe(1);
  });

  test('propone y guarda la combinación de métodos', async () => {
    const db = await setup();
    await saveBodyEstimate(db, { method: 'visual_reference', bodyFatPct: 22, lowPct: 18, highPct: 26, uncertaintyPct: 4 }, {}, TODAY);
    expect(await getCombinedSuggestion(db, TODAY, 'male')).toBeNull();
    await saveBodyEstimate(db, { method: 'known_value', bodyFatPct: 15, lowPct: 13, highPct: 17, uncertaintyPct: 2 }, { knownSource: 'dexa' }, TODAY);
    const s = await getCombinedSuggestion(db, TODAY, 'male');
    expect(s?.estimate.bodyFatPct).toBeCloseTo(16.4, 1);
    await saveCombinedEstimate(db, TODAY, 'male');
    expect((await getActiveAssessment(db))?.method).toBe('combined');
  });

  test('estimación manual informa errores de medidas', () => {
    const r = computeManualEstimate('tape', { ...EMPTY_MANUAL_FORM, neck: '40', waist: '39' }, 'male', 180);
    expect(r.value).toBeNull();
    expect(r.error).toContain('cintura');
  });
});

describe('Catálogo tras escanear', () => {
  test('el producto escaneado aparece en la búsqueda local', async () => {
    const db = await createInitializedDb();
    await lookupBarcode(db, '3017620422003', async () => product);
    expect((await searchFoods(db, 'avellanas'))[0]?.barcode).toBe('3017620422003');
  });
});
