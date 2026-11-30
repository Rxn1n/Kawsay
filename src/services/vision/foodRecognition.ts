import type { Db } from '../../db/db';
import { cleanPredictions, type FoodPrediction } from '../../vision/foodClassifier';
import { getFoodClassifier } from './mediapipe';

/** Clasifica una foto de comida en el dispositivo y devuelve las 3 opciones más probables. */
export async function classifyFood(db: Db, image: HTMLCanvasElement): Promise<FoodPrediction[]> {
  const classifier = await getFoodClassifier(db);
  const result = classifier.classify(image);
  const categories = result.classifications[0]?.categories ?? [];
  return cleanPredictions(categories, 3);
}
