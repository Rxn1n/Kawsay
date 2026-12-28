import type { Db } from '../db/db';
import { getFileset } from './vision/mediapipe';
import type { ModelKind } from './vision/models';

const base = import.meta.env.BASE_URL;
const manifest = base + 'models/manifest.json';
const runtime = 'mediapipe-wasm';
const models = 'ml-models';
const config = 'ml-manifest';
const kinds = ['food', 'pose'] as const;

export function modelFile(info: unknown, kind: ModelKind) {
  if (!info || typeof info !== 'object') return null;
  const entry = (info as Record<string, { file?: unknown }>)[kind];
  const file = entry?.file;
  return typeof file === 'string' && /^[a-zA-Z0-9_-][a-zA-Z0-9_.-]*\.(task|tflite)$/.test(file)
    ? base + 'models/' + file : null;
}

async function cached(key: string, name: string) {
  const res = await caches.match(key, { cacheName: name });
  return res?.status === 200 && !res.headers.get('content-type')?.includes('text/html') ? res : null;
}

async function resources() {
  const files = await getFileset();
  return [files.wasmLoaderPath, files.wasmBinaryPath];
}

export async function inspectOffline(db: Db) {
  const [usage, persisted, custom] = await Promise.all([
    navigator.storage?.estimate?.().catch(() => undefined),
    navigator.storage?.persisted?.().catch(() => undefined),
    db.ml_models.toCollection().primaryKeys(),
  ]);
  const controlled = !!navigator.serviceWorker?.controller;
  let cache = false;
  try { if (typeof caches !== 'undefined') { await caches.keys(); cache = true; } }
  catch { /* El navegador puede bloquear la caché en modo privado. */ }
  const details = { usage, persisted, controlled, cache, custom };
  if (!cache) return { ...details, ready: { food: false, pose: false }, engine: false };
  const paths = await resources();
  const engine = (await Promise.all(paths.map(path => cached(path, runtime)))).every(Boolean);
  const stored = await cached(manifest, config);
  const info: unknown = await stored?.json().catch(() => null);
  const ready = { food: false, pose: false };
  for (const kind of kinds) {
    const file = modelFile(info, kind);
    ready[kind] = controlled && engine && (custom.includes(kind) || (!!file && !!await cached(file, models)));
  }
  return { ...details, ready, engine };
}

async function request(path: string, signal: AbortSignal) {
  const url = new URL(path, document.baseURI);
  if (url.origin !== location.origin || !url.pathname.startsWith(new URL(base, document.baseURI).pathname)) {
    throw new Error('El recurso debe estar en esta instalación de Kawsay.');
  }
  const response = await fetch(url.href, { signal, cache: 'no-cache', redirect: 'error' });
  if (response.status !== 200 || response.headers.get('content-type')?.includes('text/html')) {
    throw new Error('No se encontró el archivo solicitado. Revisa la conexión y la publicación.');
  }
  return response;
}

/** Descarga secuencial. Cada archivo terminado se conserva si el usuario cancela el siguiente. */
export async function prepareOffline(db: Db, kind: ModelKind, signal: AbortSignal, progress: (label: string) => void) {
  if (!navigator.serviceWorker?.controller || typeof caches === 'undefined') {
    throw new Error('Abre Kawsay de nuevo con conexión antes de preparar las cámaras.');
  }
  const ensure = async (path: string, name: string) => {
    signal.throwIfAborted();
    if (await cached(path, name)) return;
    const response = await request(path, signal);
    await (await caches.open(name)).put(path, response);
  };
  progress('Preparando el motor de visión…');
  for (const path of await resources()) await ensure(path, runtime);
  if (!await db.ml_models.where('id').equals(kind).count()) {
    progress('Comprobando el catálogo de modelos…');
    const stored = await cached(manifest, config);
    let file = modelFile(await stored?.json().catch(() => null), kind);
    if (!file) {
      const response = await request(manifest, signal);
      file = modelFile(await response.clone().json(), kind);
      if (!file) throw new Error('Este modelo no está incluido en la publicación.');
      await (await caches.open(config)).put(manifest, response);
    }
    progress('Guardando el modelo en el dispositivo…');
    await ensure(file, models);
  }
  signal.throwIfAborted();
  const snapshot = await inspectOffline(db);
  if (!snapshot.ready[kind]) throw new Error('Faltan archivos. Comprueba el espacio disponible y reintenta.');
  return snapshot;
}
