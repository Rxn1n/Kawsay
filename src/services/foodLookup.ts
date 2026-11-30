import type { Food } from '../db/models';
import { getFoodByBarcode, getFoodById, insertFood, searchFoods } from '../db/repositories';
import type { NewFood } from '../db/repositories/foodRepo';
import type { Db } from '../db/db';
import { translateFoodLabel, type FoodPrediction, type TranslatedLabel } from '../vision/foodClassifier';
import { OffError, fetchOffProduct, isValidGtin, normalizeBarcode } from './openFoodFacts';

export type BarcodeLookupResult =
  | { status: 'found'; food: Food; source: 'local' | 'open_food_facts' }
  | { status: 'not_found' | 'error'; barcode: string; message: string; canCreate: boolean };

/**
 * Busca un código de barras: primero en el catálogo local (sin conexión) y,
 * si no está, en Open Food Facts. Lo encontrado se guarda en el catálogo para
 * que la próxima vez funcione offline.
 */
export async function lookupBarcode(
  db: Db,
  raw: string,
  fetcher: (code: string) => Promise<NewFood> = fetchOffProduct,
): Promise<BarcodeLookupResult> {
  const barcode = normalizeBarcode(raw);
  if (!isValidGtin(barcode)) {
    return { status: 'error', barcode, message: 'El código leído no es un código de producto válido.', canCreate: false };
  }

  const local = await getFoodByBarcode(db, barcode);
  if (local) return { status: 'found', food: local, source: 'local' };

  try {
    const id = await insertFood(db, await fetcher(barcode));
    const food = await getFoodById(db, id);
    if (!food) throw new Error('No se pudo guardar el producto.');
    return { status: 'found', food, source: 'open_food_facts' };
  } catch (e) {
    if (e instanceof OffError) {
      const notFound = e.code === 'NOT_FOUND' || e.code === 'NO_NUTRITION';
      return {
        status: notFound ? 'not_found' : 'error',
        barcode,
        message: e.message,
        canCreate: e.code !== 'INVALID_BARCODE',
      };
    }
    return { status: 'error', barcode, message: e instanceof Error ? e.message : String(e), canCreate: true };
  }
}

export interface FoodSuggestion {
  prediction: FoodPrediction;
  translated: TranslatedLabel;
  /** Alimento del catálogo local que mejor coincide, si existe. */
  match: Food | null;
}

/** Relaciona las predicciones del modelo con el catálogo local. */
export async function matchPredictions(db: Db, predictions: readonly FoodPrediction[]): Promise<FoodSuggestion[]> {
  const out: FoodSuggestion[] = [];
  for (const prediction of predictions) {
    const translated = translateFoodLabel(prediction.label);
    let match = (await searchFoods(db, translated.query, 1))[0] ?? null;
    if (!match && translated.terms.length > 1) {
      for (const term of translated.terms) {
        match = (await searchFoods(db, term, 1))[0] ?? null;
        if (match) break;
      }
    }
    out.push({ prediction, translated, match });
  }
  return out;
}
