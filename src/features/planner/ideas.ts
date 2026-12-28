import { scheduledFocus, type Snapshot } from '../../core/kage';
import { diffInDays } from '../../core/dateUtils';
import type { Food, MealType } from '../../db/models';
import { MEAL_TYPES } from '../../lib/nutrition';
import { datesOf, revise, slot, type PlannedMeal, type Week } from './week';

type Idea = [string, string, Record<string, number>];
// Cantidades de ejemplo para preparar el plato. Los alimentos cocidos se pesan ya preparados.
const breakfasts: Idea[] = [
  ['Tigrillo sencillo', 'Aplasta el verde caliente. Mezcla con el huevo revuelto ya cocido y acompaña con aguacate.', { 'dish:verde_asado': 180, huevo_entero: 100, aguacate: 50 }],
  ['Avena con guineo', 'Cocina la avena en leche y añade el guineo en rodajas.', { avena_hojuelas: 55, leche_entera: 240, platano_banana: 120 }],
  ['Tostadas con huevo y aguacate', 'Unta el aguacate sobre el pan tostado y coloca encima el huevo cocido.', { pan_integral: 70, huevo_entero: 100, aguacate: 60 }],
  ['Yogur con manzana y avena', 'Corta la manzana, mezcla con el yogur y añade la avena.', { yogur_griego_descremado: 200, manzana: 150, avena_hojuelas: 50 }],
  ['Verde con fréjol y aguacate', 'Aplasta el verde asado y reparte encima el fréjol caliente y el aguacate.', { 'dish:verde_asado': 180, frijoles_negros_cocidos: 120, aguacate: 60 }],
];
const mains: Idea[] = [
  ['Arroz con menestra de lentejas', 'Calienta las lentejas con un poco de su caldo. Sirve junto al arroz con aguacate y ensalada.', { arroz_blanco_cocido: 180, lentejas_cocidas: 160, aguacate: 60, 'dish:ensalada_verde': 100 }],
  ['Locro sencillo de papa', 'Calienta la papa con leche y un poco de agua, aplasta una parte para espesar y sirve con huevo cocido y aguacate.', { papa_cocida: 280, leche_entera: 160, aguacate: 60, huevo_entero: 100 }],
  ['Arroz con pollo y verduras', 'Desmenuza el pollo cocido y saltéalo con el arroz y las verduras.', { pollo_pechuga_cocida: 120, arroz_blanco_cocido: 180, 'dish:verduras_salteadas': 140, aceite_oliva: 8 }],
  ['Tortillas de verde con fréjol', 'Forma tortillas con el verde asado y el fréjol machacado. Dóralas en una sartén y acompaña con aguacate.', { 'dish:verde_asado': 200, frijoles_negros_cocidos: 140, aceite_oliva: 8, aguacate: 50 }],
  ['Papas doradas con huevo', 'Dora la papa cocida con aceite. Sirve con huevos cocidos, brócoli y aguacate.', { papa_cocida: 250, huevo_entero: 100, brocoli_cocido: 130, aguacate: 60, aceite_oliva: 8 }],
  ['Ensalada de camote y pollo', 'Corta el camote cocido en cubos y añade pollo desmenuzado, ensalada y aguacate.', { camote_cocido: 220, pollo_pechuga_cocida: 120, 'dish:ensalada_verde': 120, aguacate: 70 }],
  ['Menestra de fréjol con arroz y verde', 'Sirve los fréjoles calientes con arroz y verde asado. Acompaña con ensalada.', { frijoles_negros_cocidos: 160, arroz_blanco_cocido: 150, 'dish:verde_asado': 100, 'dish:ensalada_verde': 100 }],
  ['Tortillas de papa con lentejas', 'Mezcla las lentejas escurridas con la papa aplastada, forma tortillas y dora por ambos lados. Sirve con ensalada.', { papa_cocida: 240, lentejas_cocidas: 140, aceite_oliva: 10, 'dish:ensalada_verde': 120 }],
  ['Pescado con arroz y aguacate', 'Sirve el pescado ya cocido sobre arroz y acompaña con aguacate y brócoli.', { 'dish:pescado_plancha': 140, arroz_blanco_cocido: 180, aguacate: 65, brocoli_cocido: 120 }],
];
const snacks: Idea[] = [
  ['Batido de guineo', 'Licúa el guineo con la leche y la avena.', { platano_banana: 120, leche_entera: 220, avena_hojuelas: 25 }],
  ['Tostada con aguacate', 'Tuesta el pan y cubre con el aguacate machacado.', { pan_integral: 65, aguacate: 70 }],
  ['Fruta con yogur', 'Mezcla la fruta con yogur al momento de servir.', { 'dish:fruta_picada': 180, yogur_griego_descremado: 160 }],
];
const portable: Idea[] = [
  ['Guineo y pan integral', 'Para llevar al entrenamiento. Guarda el guineo entero y el pan por separado.', { platano_banana: 120, pan_integral: 70 }],
  ['Manzana con sándwich de guineo', 'Arma el sándwich con rodajas de guineo y lleva la manzana entera.', { manzana: 140, pan_integral: 60, platano_banana: 80 }],
  ['Verde asado con manzana', 'Corta el verde en bastones y empaca la manzana por separado.', { 'dish:verde_asado': 150, manzana: 150 }],
];

export function suggestions(foods: Food[], type: MealType, training: boolean): PlannedMeal[] {
  const byKey = new Map(foods.map(f => [f.seedKey, f]));
  const ideas = type === 'breakfast' ? breakfasts : type === 'snack' ? (training ? portable : snacks) : mains;
  return ideas.flatMap(([name, note, ingredients]) => {
    const items = Object.entries(ingredients).map(([key, grams]) => ({ foodId: byKey.get(key)?.id ?? 0, grams }));
    return items.every(i => i.foodId) ? [{ name, note, items, automatic: true }] : [];
  });
}

function idea(foods: Food[], date: string, type: MealType, training: boolean) {
  const choices = suggestions(foods, type, training);
  if (!choices.length) throw new Error('Faltan alimentos del catálogo para generar ideas.');
  const index = diffInDays('1970-01-05', date) + (type === 'dinner' ? 4 : 0);
  return choices[((index % choices.length) + choices.length) % choices.length]!;
}

export function fillWeek(start: string, week: Week, foods: Food[], from = start, recorded: ReadonlySet<string> = new Set()): Week {
  const meals = { ...week.meals };
  for (const date of datesOf(start)) {
    if (date < from) continue;
    for (const type of MEAL_TYPES) {
      const key = slot(date, type);
      if (!recorded.has(key)) meals[key] ??= idea(foods, date, type, week.training.includes(date));
    }
  }
  return revise(week, meals);
}

export function toggleTraining(week: Week, date: string, foods: Food[], logged: boolean): Week {
  const active = !week.training.includes(date);
  const training = active ? [...week.training, date] : week.training.filter(d => d !== date);
  const meals = { ...week.meals };
  const key = slot(date, 'snack');
  if (meals[key]?.automatic && !logged) meals[key] = idea(foods, date, 'snack', active);
  return revise({ ...week, training }, meals);
}

/** Importar el calendario solo por petición explícita, sin reinterpretar el pasado. */
export function applyKageWeek(start: string, week: Week, snapshot: Snapshot, foods: Food[], logged: Set<string>, today: string) {
  let result = week;
  for (const date of datesOf(start)) {
    if (date < today) continue;
    const training = scheduledFocus(snapshot, date) !== 'libre';
    if (training !== result.training.includes(date)) {
      result = toggleTraining(result, date, foods, logged.has(slot(date, 'snack')));
    }
  }
  return result;
}
