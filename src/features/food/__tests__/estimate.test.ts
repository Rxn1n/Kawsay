import { readFileSync } from 'node:fs';
import { join } from 'node:path';

import { DISH_CATEGORIES } from '../../../data/dishCategories';
import { DISHES } from '../../../data/dishes';
import { createInitializedDb } from '../../../db/testing/testDb';
import { getFoodById } from '../../../db/repositories';
import { ensureEstimateFood } from '../../../services/estimateFoods';
import { categoryEstimate, estimateForLabel, localSuggestions, nutritionFor, rankEstimates, typicalPortion } from '../estimate';

const labels = readFileSync(join(process.cwd(), 'src/data/__fixtures__/aiy_food_labels.txt'), 'utf8').trim().split('|');

const atwater = (n: readonly number[]) => 4 * n[1]! + 4 * n[2]! + 9 * n[3]!;

describe('Estimador de calorías por foto', () => {
  test('cualquier comida que reconoce el modelo recibe una estimación', () => {
    expect(labels.length).toBeGreaterThan(1900);
    let generic = 0;
    for (const label of labels) {
      const e = estimateForLabel(label);
      expect(e.kcal100g).toBeGreaterThan(0);
      expect(typicalPortion(e.portions).grams).toBeGreaterThan(0);
      if (e.kind === 'generic') generic += 1;
    }
    // Menos del 1 % cae en "plato mixto" sin tipo reconocido.
    expect(generic / labels.length).toBeLessThan(0.01);
  });

  test('los valores de platos y tipos son coherentes (Atwater ±15 %)', () => {
    for (const d of DISHES) {
      expect(Math.abs(atwater(d.n) - d.n[0]) / d.n[0]).toBeLessThan(0.15);
      expect(d.portions.length).toBeGreaterThan(0);
    }
    for (const c of Object.values(DISH_CATEGORIES)) {
      expect(Math.abs(atwater(c.n) - c.n[0]) / c.n[0]).toBeLessThan(0.15);
    }
    expect(new Set(DISHES.map((d) => d.key)).size).toBe(DISHES.length);
  });

  test('reconoce platos concretos y tipos de plato', () => {
    expect(estimateForLabel('Ceviche').name).toBe('Ceviche (camarón o pescado)');
    expect(estimateForLabel('Fried rice').name).toContain('Chaulafán');
    expect(estimateForLabel('White rice').seedKey).toBe('arroz_blanco_cocido');
    expect(estimateForLabel('Beef noodle soup').category.key).toBe('sopa');
    expect(estimateForLabel('Some unknown soup').category.key).toBe('sopa');
    expect(estimateForLabel('Chocolate lava cake').category.key).toBe('pastel');
    expect(estimateForLabel('Zzz qwerty').kind).toBe('generic');
  });

  test('porciones pequeña / típica / grande y nutrientes por porción', () => {
    const e = estimateForLabel('Hamburger');
    const typical = typicalPortion(e.portions);
    expect(typical.label).toBe('1 unidad');
    expect(e.portions[0]!.grams).toBeLessThan(typical.grams);
    expect(e.portions[2]!.grams).toBeGreaterThan(typical.grams);
    expect(nutritionFor(e, 220).kcal).toBe(561);
  });

  test('agrupa etiquetas que llevan al mismo plato y descarta ids sin nombre', () => {
    const ranked = rankEstimates([
      { label: 'Chow mein', score: 0.2 },
      { label: 'Lo mein', score: 0.15 },
      { label: '/g/11b8_rxx4d', score: 0.5 },
      { label: 'Pad thai', score: 0.1 },
      { label: 'Ramen', score: 0.3 },
    ]);
    expect(ranked[0]!.estimate.name).toContain('Tallarín');
    expect(ranked[0]!.score).toBeCloseTo(0.45);
    expect(ranked.every((r) => !r.labels.some((l) => l.startsWith('/')))).toBe(true);
  });

  test('sugiere platos típicos del mismo tipo (p. ej. encebollado para una sopa)', () => {
    const ranked = rankEstimates([{ label: 'Pozole', score: 0.4 }, { label: 'Pho', score: 0.2 }]);
    const names = localSuggestions(ranked).map((e) => e.name);
    expect(names).toContain('Encebollado');
    expect(estimateForLabel('Pepperoni').name).toBe('Pizza');
  });

  test('crea el alimento en el catálogo una sola vez', async () => {
    const db = await createInitializedDb();
    const est = categoryEstimate('sopa', 'Mystery soup');
    const id1 = await ensureEstimateFood(db, est);
    const id2 = await ensureEstimateFood(db, est);
    expect(id1).toBe(id2);
    const food = await getFoodById(db, id1);
    expect(food?.defaultServingG).toBe(400);
    // Los platos conocidos ya están sembrados y no se duplican.
    const dishId = await ensureEstimateFood(db, estimateForLabel('Ceviche'));
    expect((await getFoodById(db, dishId))?.name).toBe('Ceviche (camarón o pescado)');
  });
});
