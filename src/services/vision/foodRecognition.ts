import type { Db } from '../../db/db';
import { rankEstimates, type RankedEstimate } from '../../features/food/estimate';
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
export async function classifyFood(db: Db, image: HTMLCanvasElement, k = 12): Promise<FoodPrediction[]> {
  const classifier = await getFoodClassifier(db);
  const views = [image, centerCrop(image, 0.7)];
  const scores = new Map<string, FoodPrediction>();
  for (const view of views) {
    const categories = classifier.classify(view).classifications[0]?.categories ?? [];
    for (const p of cleanPredictions(categories, 40, 0.005)) {
      const prev = scores.get(p.label);
      // Promedio entre vistas: una etiqueta que aparece en ambas gana peso.
      const score = p.score / views.length;
      scores.set(p.label, prev ? { ...prev, score: prev.score + score } : { ...p, score });
    }
  }
  return [...scores.values()].sort((a, b) => b.score - a.score).slice(0, k);
}

/** Foto → platos estimados (agrupando etiquetas equivalentes). */
export async function recognizeDishes(db: Db, image: HTMLCanvasElement): Promise<RankedEstimate[]> {
  return rankEstimates(await classifyFood(db, image), 6);
}
