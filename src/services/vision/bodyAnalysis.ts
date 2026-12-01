import {
  AnthropometryError,
  estimateFromSilhouette,
  type EstimatedCircumferences,
  type SilhouetteCalibration,
} from '../../core/anthropometry';
import type { BiologicalSex, BodyFatEstimate } from '../../core/types';
import type { Db } from '../../db/db';
import { fromPoseLandmarkerResult, measureSilhouette, type SilhouetteResult } from '../../vision/poseSilhouette';
import { fallbackPoseToCpu, getPoseLandmarker } from './mediapipe';

export interface BodyPhotoAnalysis {
  silhouette: SilhouetteResult;
  estimate: (BodyFatEstimate & { circumferences: EstimatedCircumferences }) | null;
  /** Mensaje si la silueta se midió pero la fórmula no dio un valor plausible. */
  error: string | null;
}

/**
 * Foto frontal de cuerpo completo → MediaPipe Pose Landmarker (puntos +
 * máscara) → anchos de cuello, cintura y cadera → circunferencias (elipse,
 * calibrables) → fórmula de la Marina de EE. UU.
 */
export async function analyzeBodyPhoto(
  db: Db,
  image: HTMLCanvasElement,
  profile: { sex: BiologicalSex; heightCm: number },
  calibration: SilhouetteCalibration | null,
): Promise<BodyPhotoAnalysis> {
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
    const silhouette = measureSilhouette(fromPoseLandmarkerResult(landmarks, mask), profile.sex);
    if (!silhouette.ok || !silhouette.measurements) return { silhouette, estimate: null, error: null };
    try {
      const estimate = estimateFromSilhouette({
        sex: profile.sex,
        heightCm: profile.heightCm,
        ...silhouette.measurements,
        calibration,
      });
      return { silhouette, estimate, error: null };
    } catch (e) {
      return {
        silhouette,
        estimate: null,
        error: e instanceof AnthropometryError ? e.message : 'No se pudo calcular el % de grasa con esta foto.',
      };
    }
  } finally {
    // Libera la memoria WebGL/WASM de las máscaras.
    result.close();
  }
}
