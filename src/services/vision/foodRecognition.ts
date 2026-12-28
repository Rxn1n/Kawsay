import { focusRect, type FocusArea } from '../../features/food/plate';
import type { Db } from '../../db/db';
import { isReadableLabel, rankEstimates, type RankedEstimate } from '../../features/food/estimate';
import { cleanPredictions, type FoodPrediction } from '../../vision/foodClassifier';
import { getFoodClassifier } from './mediapipe';

/** Recorte cuadrado centrado (el plato suele estar en el centro de la foto). */
function centerCrop(image: HTMLCanvasElement, fraction: number): HTMLCanvasElement {
  const side = Math.round(Math.min(image.width, image.height) * fraction);
  const canvas = document.createElement('canvas');
  canvas.width = side;
  canvas.height = side;
  const ctx = canvas.getContext('2d');
  if (!ctx) return image;
  ctx.drawImage(image, (image.width - side) / 2, (image.height - side) / 2, side, side, 0, 0, side, side);
  return canvas;
}

/**
 * Clasifica una foto de comida en el dispositivo. Analiza la imagen completa
 * y un recorte central, combina las puntuaciones y devuelve las etiquetas más
 * probables (con nombre legible).
 */
async function classifyViews(db: Db, image: HTMLCanvasElement, k: number) {
  const classifier = await getFoodClassifier(db);
  const views = [image, centerCrop(image, 0.7)];
  const scores = new Map<string, FoodPrediction>();
  const leaders: (string | undefined)[] = [];
  for (const view of views) {
    const categories = classifier.classify(view).classifications[0]?.categories ?? [];
    if (view !== image) view.width = view.height = 0;
    const predictions = cleanPredictions(categories, 40, 0.005).filter(p => isReadableLabel(p.label));
    leaders.push(rankEstimates(predictions, 1)[0]?.estimate.seedKey);
    for (const p of predictions) {
      const prev = scores.get(p.label);
      // Promedio entre vistas: una etiqueta que aparece en ambas gana peso.
      const score = p.score / views.length;
      scores.set(p.label, prev ? { ...prev, score: prev.score + score } : { ...p, score });
    }
  }
  return { predictions: [...scores.values()].sort((a, b) => b.score - a.score).slice(0, k), leaders };
}

export async function classifyFood(db: Db, image: HTMLCanvasElement, k = 12): Promise<FoodPrediction[]> {
  return (await classifyViews(db, image, k)).predictions;
}

// No presentar otra comida completa (p. ej. lasaña al ver una pizza) como guarnición.
const SIDE_CATEGORIES = new Set(['verdura', 'fruta', 'ensalada', 'fritura', 'tuberculo', 'huevos', 'pan', 'legumbres', 'bebida']);
const SINGLE_PROTEINS = new Set(['pollo_pechuga_cocida', 'dish:carne_asada', 'dish:camaron_cocido',
  'dish:pescado_plancha', 'dish:pescado_frito', 'dish:pollo_asado', 'dish:pollo_frito', 'dish:camarones', 'dish:camarones_apanados']);
export function possibleSide(hit: RankedEstimate, main?: RankedEstimate) {
  const category = hit.estimate.category.key;
  if (SINGLE_PROTEINS.has(hit.estimate.seedKey)) {
    return hit.score >= 0.36 && !!main && ['arroz', 'tuberculo', 'legumbres', 'ensalada', 'fritura'].includes(main.estimate.category.key);
  }
  return hit.score >= 0.24 && hit.estimate.kind === 'dish' && category !== main?.estimate.category.key &&
    (SIDE_CATEGORIES.has(category) || hit.estimate.seedKey === 'arroz_blanco_cocido');
}

/** Examina los bordes por separado. Nunca suma su puntuación a la del plato principal. */
export async function recognizePlate(db: Db, image: HTMLCanvasElement) {
  const { predictions: main, leaders } = await classifyViews(db, image, 32);
  const ranked = rankEstimates(main, 12).filter(r => r.estimate.kind !== 'generic' && r.score >= 0.025).slice(0, 6);
  const extra = new Map<string, RankedEstimate>();
  const first = ranked[0]?.estimate.seedKey;
  const classifier = await getFoodClassifier(db);
  const patch = document.createElement('canvas');
  const side = Math.round(Math.min(image.width, image.height) * 0.58);
  patch.width = patch.height = Math.min(384, side);
  const c = patch.getContext('2d');
  if (c && side >= 96) {
    for (const y of [0, image.height - side]) {
      for (const x of [0, image.width - side]) {
        c.drawImage(image, x, y, side, side, 0, 0, patch.width, patch.height);
        const categories = classifier.classify(patch).classifications[0]?.categories ?? [];
        const [hit, next] = rankEstimates(cleanPredictions(categories, 8, 0.04), 2);
        if (!hit || hit.score - (next?.score ?? 0) < 0.08 || !possibleSide(hit, ranked[0])) continue;
        const key = hit.estimate.seedKey;
        if (key !== first && hit.score > (extra.get(key)?.score ?? 0)) extra.set(key, hit);
      }
    }
  }
  patch.width = patch.height = 0;
  const agreement = leaders.every(key => key === first);
  return { agreement, ranked: ranked.filter(r => !extra.has(r.estimate.seedKey)), sides: [...extra.values()].sort((a,b) => b.score - a.score) };
}

/** La selección manual se evalúa aparte para que el resto del plato no domine el resultado. */
export async function recognizeArea(db: Db, image: HTMLImageElement, area: FocusArea) {
  const { left, top, side } = focusRect(image.naturalWidth, image.naturalHeight, area);
  const crop = document.createElement('canvas');
  crop.width = crop.height = Math.min(side, 480);
  const ctx = crop.getContext('2d');
  if (!ctx) throw new Error('No se pudo preparar el recorte.');
  try {
    ctx.drawImage(image, left, top, side, side, 0, 0, crop.width, crop.height);
    const ranked = rankEstimates(await classifyFood(db, crop, 24), 8);
    return ranked.filter(r => r.estimate.kind !== 'generic' && r.score >= 0.05).slice(0, 4);
  } finally {
    crop.width = crop.height = 0;
  }
}
