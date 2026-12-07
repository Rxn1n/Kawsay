/**
 * Estimador de calorías para cualquier comida reconocida.
 *
 * 1. Si la etiqueta del modelo corresponde a un plato de la base (`DISHES`),
 *    usa sus valores.
 * 2. Si no, la clasifica por palabras clave en un tipo de plato (sopa, arroz,
 *    postre…) y usa los valores promedio de ese tipo.
 * 3. Si nada coincide, usa "plato mixto".
 *
 * Así siempre hay una estimación que el usuario puede ajustar con el tamaño
 * de la porción.
 */
import { CATEGORY_RULES, DISH_CATEGORIES, LABEL_OVERRIDES, type DishCategory, type DishCategoryKey } from '../../data/dishCategories';
import { DISHES, type DishData } from '../../data/dishes';
import seedData from '../../data/seed_foods.json';
import type { Portion } from '../../db/models';

export type EstimateKind = 'dish' | 'category' | 'generic';

export interface FoodEstimate {
  /** Clave estable para guardarlo en el catálogo (`seed_key`). */
  seedKey: string;
  name: string;
  /** Etiqueta original del modelo, si viene de una foto. */
  modelLabel: string | null;
  kind: EstimateKind;
  category: DishCategory;
  kcal100g: number;
  protein100g: number;
  carbs100g: number;
  fat100g: number;
  fiber100g: number;
  /** La primera es la porción típica. */
  portions: Portion[];
  /** Sinónimos para la búsqueda. */
  searchExtra: string;
}

export function normalizeLabel(text: string): string {
  return text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .replace(/[æ]/g, 'ae')
    .replace(/[ø]/g, 'o')
    .replace(/[ł]/g, 'l')
    .replace(/[đ]/g, 'd')
    .replace(/[ı]/g, 'i')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const round5 = (g: number) => Math.max(5, Math.round(g / 5) * 5);

/** Porciones con variantes pequeña/grande alrededor de la típica. */
export function sizedPortions(base: readonly (readonly [string, number])[]): Portion[] {
  const [first, ...rest] = base;
  if (!first) return [{ label: '100 g', grams: 100 }];
  const [label, grams] = first;
  const out: Portion[] = [
    { label: 'Porción pequeña', grams: round5(grams * 0.65) },
    { label, grams },
    { label: 'Porción grande', grams: round5(grams * 1.4) },
    ...rest.map(([l, g]) => ({ label: l, grams: g })),
  ];
  const seen = new Set<number>();
  return out.filter((p) => (seen.has(p.grams) ? false : (seen.add(p.grams), true)));
}

/** La porción típica es la del medio en `sizedPortions`. */
export function typicalPortion(portions: readonly Portion[]): Portion {
  return portions[1] ?? portions[0] ?? { label: '100 g', grams: 100 };
}

let aliasIndex: Map<string, DishData> | null = null;
function dishByAlias(): Map<string, DishData> {
  if (aliasIndex) return aliasIndex;
  aliasIndex = new Map();
  for (const d of DISHES) {
    for (const alias of [...(d.en ?? '').split('|'), d.name, d.key.replace(/_/g, ' ')]) {
      const key = normalizeLabel(alias);
      if (key && !aliasIndex.has(key)) aliasIndex.set(key, d);
    }
  }
  return aliasIndex;
}

export function dishEstimate(d: DishData, modelLabel: string | null = null): FoodEstimate {
  const [kcal, p, c, f, fiber] = d.n;
  const category = DISH_CATEGORIES[d.cat];
  return {
    seedKey: `dish:${d.key}`,
    name: d.name,
    modelLabel,
    kind: 'dish',
    category,
    kcal100g: kcal,
    protein100g: p,
    carbs100g: c,
    fat100g: f,
    fiber100g: fiber,
    portions: sizedPortions(d.portions),
    searchExtra: [d.es ?? '', category.label].join(' '),
  };
}

export function categoryEstimate(key: DishCategoryKey, modelLabel: string | null = null): FoodEstimate {
  const category = DISH_CATEGORIES[key];
  const [kcal, p, c, f, fiber] = category.n;
  const fromLabel = modelLabel !== null;
  return {
    seedKey: fromLabel ? `est:${normalizeLabel(modelLabel).replace(/ /g, '_').slice(0, 60)}` : `cat:${key}`,
    name: fromLabel ? `${modelLabel} (${category.label.toLowerCase()})` : `${category.label} (estimado)`,
    modelLabel,
    kind: fromLabel ? (key === 'plato' ? 'generic' : 'category') : 'category',
    category,
    kcal100g: kcal,
    protein100g: p,
    carbs100g: c,
    fat100g: f,
    fiber100g: fiber,
    portions: sizedPortions([[category.servingLabel, category.servingG]]),
    searchExtra: category.label,
  };
}

/** Tipo de plato deducido de la etiqueta del modelo (o "plato mixto"). */
export function categoryForLabel(label: string): DishCategoryKey {
  const text = normalizeLabel(label);
  const override = LABEL_OVERRIDES.get(text);
  if (override) return override;
  for (const rule of CATEGORY_RULES) if (rule.re.test(text)) return rule.cat;
  return 'plato';
}

/** Etiquetas del modelo que corresponden a un alimento básico del catálogo semilla. */
const SEED_LABELS: Record<string, string> = {
  'white rice': 'arroz_blanco_cocido',
};

function seedEstimate(seedKey: string, modelLabel: string): FoodEstimate | null {
  const f = seedData.foods.find((x) => x.seed_key === seedKey);
  if (!f) return null;
  const category = DISH_CATEGORIES[f.category === 'cereales' ? 'arroz' : f.category === 'tuberculos' ? 'tuberculo' : 'plato'];
  return {
    seedKey: f.seed_key,
    name: f.name,
    modelLabel,
    kind: 'dish',
    category,
    kcal100g: f.kcal_100g,
    protein100g: f.protein_100g,
    carbs100g: f.carbs_100g,
    fat100g: f.fat_100g,
    fiber100g: f.fiber_100g,
    portions: sizedPortions(f.portions.map((p) => [p.label, p.grams] as const)),
    searchExtra: '',
  };
}

/** Estimación para cualquier etiqueta del clasificador. */
export function estimateForLabel(label: string): FoodEstimate {
  const seedKey = SEED_LABELS[normalizeLabel(label)];
  const seeded = seedKey ? seedEstimate(seedKey, label) : null;
  if (seeded) return seeded;
  const dish = dishByAlias().get(normalizeLabel(label));
  if (dish) return dishEstimate(dish, label);
  return categoryEstimate(categoryForLabel(label), label);
}

/** Calorías y macros de una porción. */
export function nutritionFor(e: Pick<FoodEstimate, 'kcal100g' | 'protein100g' | 'carbs100g' | 'fat100g'>, grams: number) {
  const k = grams / 100;
  return {
    kcal: Math.round(e.kcal100g * k),
    proteinG: Math.round(e.protein100g * k * 10) / 10,
    carbsG: Math.round(e.carbs100g * k * 10) / 10,
    fatG: Math.round(e.fat100g * k * 10) / 10,
  };
}

/** Etiquetas del modelo sin nombre legible (ids de Knowledge Graph). */
export function isReadableLabel(label: string): boolean {
  return !!label && !label.startsWith('/') && !label.startsWith('__');
}

export interface RankedEstimate {
  estimate: FoodEstimate;
  score: number;
  labels: string[];
}

/** Agrupa predicciones que llevan al mismo plato y suma su confianza. */
export function rankEstimates(predictions: readonly { label: string; score: number }[], limit = 5): RankedEstimate[] {
  const byKey = new Map<string, RankedEstimate>();
  for (const p of predictions) {
    if (!isReadableLabel(p.label)) continue;
    const estimate = estimateForLabel(p.label);
    const existing = byKey.get(estimate.seedKey);
    if (existing) {
      existing.score += p.score;
      existing.labels.push(p.label);
    } else {
      byKey.set(estimate.seedKey, { estimate, score: p.score, labels: [p.label] });
    }
  }
  return [...byKey.values()].sort((a, b) => b.score - a.score).slice(0, limit);
}

/** Tipos de plato que se confunden fácilmente entre sí en una foto. */
const RELATED: DishCategoryKey[][] = [
  ['sopa', 'sopa_crema'],
  ['guiso', 'curry', 'legumbres'],
  ['arroz'],
  ['carne', 'cerdo', 'pollo'],
  ['tuberculo', 'fritura', 'bocadito'],
  ['pescado'],
  ['antojito', 'pan', 'desayuno'],
];

/**
 * Platos típicos de la región del mismo tipo que lo reconocido: el modelo
 * fue entrenado con cocina internacional y no conoce, por ejemplo, el
 * encebollado, pero sí reconoce que es una sopa.
 */
export function localSuggestions(ranked: readonly RankedEstimate[], limit = 4): FoodEstimate[] {
  const cats = new Set<DishCategoryKey>();
  for (const r of ranked.slice(0, 3)) {
    const key = r.estimate.category.key;
    for (const group of RELATED) if (group.includes(key)) group.forEach((c) => cats.add(c));
  }
  const shown = new Set(ranked.map((r) => r.estimate.seedKey));
  return DISHES.filter((d) => d.local && cats.has(d.cat) && !shown.has(`dish:${d.key}`))
    .slice(0, limit)
    .map((d) => dishEstimate(d));
}
