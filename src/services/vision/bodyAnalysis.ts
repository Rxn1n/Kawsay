import type { BiologicalSex } from '../../core/types';
import type { Db } from '../../db/db';
import { fromPoseLandmarkerResult, measureSilhouette, type SilhouetteResult } from '../../vision/poseSilhouette';
import { fallbackPoseToCpu, getPoseLandmarker } from './mediapipe';

/** Extrae medidas y guías antes de liberar la máscara del modelo. */
export async function analyzeBodyPhoto(
  db: Db,
  image: HTMLCanvasElement,
  sex: BiologicalSex,
  front?: NonNullable<SilhouetteResult['measurements']>,
): Promise<SilhouetteResult> {
  let result;
  try {
    result = (await getPoseLandmarker(db)).detect(image);
  } catch (e) {
    // Si la GPU del dispositivo falla al ejecutar el modelo, se reintenta una vez en CPU.
    if (!fallbackPoseToCpu()) throw e;
    result = (await getPoseLandmarker(db)).detect(image);
  }
  try {
    const landmarks = result.landmarks[0] ?? [];
    const mpMask = result.segmentationMasks?.[0];
    const mask = mpMask ? { data: mpMask.getAsFloat32Array(), width: mpMask.width, height: mpMask.height } : null;
    return measureSilhouette(fromPoseLandmarkerResult(landmarks, mask), sex, front);
  } finally {
    // Libera la memoria WebGL/WASM de las máscaras.
    result.close();
  }
}
