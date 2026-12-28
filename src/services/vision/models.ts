import type { Db } from '../../db/db';

/**
 * Qué modelo usar para cada tarea:
 *  1. Uno importado por el usuario (guardado en IndexedDB), si existe.
 *  2. El desplegado junto a la app (public/models, descrito en manifest.json).
 */

export type ModelKind = 'food' | 'pose';

export interface DeployedModel {
  id: string;
  file: string;
  kind: 'task' | 'tflite';
  license: string;
  /** Solo comida: 'food' (clasificador de platos) o 'general' (ImageNet). */
  domain?: 'food' | 'general';
}

export interface ModelManifest {
  generatedAt: string;
  pose: DeployedModel | null;
  food: DeployedModel | null;
}

export type ModelSource =
  | { type: 'custom'; name: string; buffer: Uint8Array }
  | { type: 'deployed'; url: string; model: DeployedModel };

const base = import.meta.env.BASE_URL;
let manifestPromise: Promise<ModelManifest | null> | null = null;

export function loadModelManifest(): Promise<ModelManifest | null> {
  if (manifestPromise) return manifestPromise;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 10000);
  manifestPromise = fetch(`${base}models/manifest.json`, { cache: 'no-cache', signal: controller.signal })
    .then(r => r.ok ? r.json() as Promise<ModelManifest> : null)
    .catch(() => null)
    .then(result => {
      clearTimeout(timer);
      if (!result) manifestPromise = null;
      return result;
    });
  return manifestPromise;
}

export async function resolveModelSource(db: Db, kind: ModelKind): Promise<ModelSource | null> {
  const custom = await db.ml_models.get(kind);
  if (custom) return { type: 'custom', name: custom.name, buffer: new Uint8Array(custom.data) };
  const manifest = await loadModelManifest();
  const model = manifest?.[kind];
  return model ? { type: 'deployed', url: `${base}models/${model.file}`, model } : null;
}

/** Valida y guarda un modelo elegido por el usuario. Pose: paquete .task; comida: .tflite con metadatos. */
export async function importModelFile(db: Db, kind: ModelKind, file: File): Promise<void> {
  const data = await file.arrayBuffer();
  const bytes = new Uint8Array(data);
  if (bytes.length < 100_000) throw new Error('El archivo es demasiado pequeño para ser un modelo.');
  // Firma ZIP "PK\x03\x04" en los primeros bytes (algunos .task llevan un pequeño relleno inicial).
  const isZip = bytes.subarray(0, 64).some((b, i, a) => b === 0x50 && a[i + 1] === 0x4b && a[i + 2] === 0x03 && a[i + 3] === 0x04);
  const isTflite = String.fromCharCode(bytes[4] ?? 0, bytes[5] ?? 0, bytes[6] ?? 0, bytes[7] ?? 0) === 'TFL3';
  if (kind === 'pose') {
    if (!isZip && !isTflite) {
      throw new Error('Para la pose se necesita un paquete MediaPipe .task (p. ej. pose_landmarker_full.task).');
    }
  } else {
    if (!isTflite) throw new Error('El archivo no es un modelo TFLite.');
    if (!new TextDecoder('latin1').decode(bytes).includes('TFLITE_METADATA')) {
      throw new Error('El modelo no incluye metadatos con etiquetas; MediaPipe no podrá usarlo.');
    }
  }
  await db.ml_models.put({ id: kind, name: file.name, data, created_at: new Date().toISOString() });
}

export async function removeCustomModel(db: Db, kind: ModelKind): Promise<void> {
  await db.ml_models.delete(kind);
}
