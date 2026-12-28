import { combos, ingredientKeys, ingredients, type Ingredient } from '../../data/combos';
import type { Db } from '../../db/db';
import { mapFood } from '../../db/models';
import type { RankedEstimate } from './estimate';

const signals: Record<string, Ingredient[]> = {
  'dish:arroz_menestra': ['arroz'],
  'dish:arroz_pollo': ['arroz', 'pollo'],
  'dish:arroz_huevo': ['arroz', 'huevo'],
  'dish:chaulafan': ['arroz'],
};

function clues(hit: RankedEstimate): Ingredient[] {
  const key = hit.estimate.seedKey;
  return signals[key] ?? ingredientKeys.filter(i => ingredients[i][1] === key);
}

/** Requiere pistas independientes de la vista general y de otra zona. */
export function visualParts(main: RankedEstimate | undefined, sides: RankedEstimate[]): Ingredient[] {
  if (!main || main.score < 0.18) return [];
  const first = clues(main);
  const extra = new Set(sides.filter(s => s.score >= 0.24).flatMap(clues).filter(i => !first.includes(i)));
  if (!first.length || !extra.size) return [];
  return [...new Set([...first, ...extra])];
}

export function visualCombos(main: RankedEstimate | undefined, sides: RankedEstimate[]) {
  const all = new Set(visualParts(main, sides));
  if (!main || !all.size) return [];
  const first = clues(main);
  const score = (parts: Ingredient[]) => parts.filter(i => all.has(i)).length / parts.length;
  return combos.filter(([, , , parts]) =>
    first.some(i => parts.includes(i)) && parts.some(i => all.has(i) && !first.includes(i)))
    .sort((a, b) => score(b[3]) - score(a[3])).slice(0, 3);
}

export function parseParts(value: string | null) {
  if (!value || value.length > ingredientKeys.join(',').length) return [];
  const keys = value.split(',');
  if (new Set(keys).size !== keys.length || keys.some(k => !Object.hasOwn(ingredients, k))) return [];
  return keys as Ingredient[];
}

export async function loadParts(db: Db, keys: Ingredient[], total = 0) {
  // Acumular décimas evita que el redondeo de las líneas altere el total.
  const base = keys.reduce((sum, key) => sum + ingredients[key][2], 0);
  const target = Number.isFinite(total) && total >= 1 && total <= 5000 ? total : base;
  let accumulated = 0;
  let previous = 0;
  const rows = await db.food_catalog.where('seed_key').anyOf(keys.map(k => ingredients[k][1])).toArray();
  return keys.map(k => {
    const [label, key, grams] = ingredients[k];
    const row = rows.find(f => f.seed_key === key);
    if (!row) throw new Error('Falta un ingrediente del catálogo. Revisa ' + label + '.');
    accumulated += grams;
    const next = Math.round(accumulated * target * 10 / base);
    const amount = String((next - previous) / 10);
    previous = next;
    return { food: mapFood(row), amount };
  });
}
