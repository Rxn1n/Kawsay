import type {
  FilesetResolver,
  ImageClassifier,
  PoseLandmarker,
  ImageClassifierOptions,
  PoseLandmarkerOptions,
} from '@mediapipe/tasks-vision';

import type { Db } from '../../db/db';
import { resolveModelSource, type ModelKind, type ModelSource } from './models';

/**
 * MediaPipe Tasks Vision en el navegador. El runtime WASM se sirve desde el
 * propio sitio (public/mediapipe/wasm), así funciona offline una vez cacheado.
 */
const WASM_PATH = `${import.meta.env.BASE_URL}mediapipe/wasm`;

type Fileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
let filesetPromise: Promise<Fileset> | null = null;

export function getFileset(): Promise<Fileset> {
  filesetPromise ??= import('@mediapipe/tasks-vision').then(({ FilesetResolver }) => FilesetResolver.forVisionTasks(WASM_PATH)).catch((e: unknown) => {
    filesetPromise = null;
    throw new Error(`No se pudo cargar el motor de visión: ${e instanceof Error ? e.message : String(e)}`);
  });
  return filesetPromise;
}

function baseOptions(source: ModelSource, delegate: 'GPU' | 'CPU') {
  return source.type === 'custom'
    ? { modelAssetBuffer: source.buffer, delegate }
    : { modelAssetPath: source.url, delegate };
}

/** Intenta GPU (WebGL) y, si falla (p. ej. algunos iPhone), usa CPU. */
async function withDelegateFallback<T>(create: (delegate: 'GPU' | 'CPU') => Promise<T>): Promise<T> {
  try {
    return await create('GPU');
  } catch {
    return create('CPU');
  }
}

const cache = new Map<ModelKind, Promise<unknown>>();

async function requireSource(db: Db, kind: ModelKind): Promise<ModelSource> {
  const source = await resolveModelSource(db, kind);
  if (!source) throw new Error('MODEL_MISSING');
  return source;
}

/** Tras un fallo de ejecución en GPU, la pose se carga solo en CPU durante el resto de la sesión. */
let poseCpuOnly = false;

export function getPoseLandmarker(db: Db): Promise<PoseLandmarker> {
  const cached = cache.get('pose') as Promise<PoseLandmarker> | undefined;
  if (cached) return cached;
  const promise = (async () => {
    const [fileset, source, { PoseLandmarker }] = await Promise.all([
      getFileset(), requireSource(db, 'pose'), import('@mediapipe/tasks-vision'),
    ]);
    const create = (delegate: 'GPU' | 'CPU') => {
      const options: PoseLandmarkerOptions = {
        baseOptions: baseOptions(source, delegate),
        runningMode: 'IMAGE',
        numPoses: 1,
        outputSegmentationMasks: true,
        minPoseDetectionConfidence: 0.5,
        minPosePresenceConfidence: 0.5,
      };
      return PoseLandmarker.createFromOptions(fileset, options);
    };
    return poseCpuOnly ? create('CPU') : withDelegateFallback(create);
  })();
  promise.catch(() => { if (cache.get('pose') === promise) cache.delete('pose'); });
  cache.set('pose', promise);
  return promise;
}

/** Descarta la instancia de pose (GPU) y fuerza CPU en la siguiente carga. Devuelve false si ya estaba en CPU. */
export function fallbackPoseToCpu(): boolean {
  if (poseCpuOnly) return false;
  poseCpuOnly = true;
  releaseVisionModel('pose');
  return true;
}

export function getFoodClassifier(db: Db): Promise<ImageClassifier> {
  const cached = cache.get('food') as Promise<ImageClassifier> | undefined;
  if (cached) return cached;
  const promise = (async () => {
    const [fileset, source, { ImageClassifier }] = await Promise.all([
      getFileset(), requireSource(db, 'food'), import('@mediapipe/tasks-vision'),
    ]);
    // Siempre en CPU: el clasificador de comida es un modelo cuantizado (uint8) y con el
    // delegado GPU MediaPipe entrega la salida en Float32, que su post-proceso rechaza
    // ("TensorsDequantizationCalculator: Unsupported input tensor type: Float32").
    const options: ImageClassifierOptions = {
      baseOptions: baseOptions(source, 'CPU'),
      runningMode: 'IMAGE',
      maxResults: 40,
      scoreThreshold: 0.005,
    };
    return ImageClassifier.createFromOptions(fileset, options);
  })();
  promise.catch(() => { if (cache.get('food') === promise) cache.delete('food'); });
  cache.set('food', promise);
  return promise;
}

/** Libera un modelo cargado (p. ej. tras importar otro). */
export function releaseVisionModel(kind: ModelKind): void {
  const cached = cache.get(kind) as Promise<{ close(): void }> | undefined;
  cache.delete(kind);
  cached?.then((m) => m.close()).catch(() => undefined);
}
