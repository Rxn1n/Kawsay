#!/usr/bin/env node
/**
 * Prepara los recursos de visión que NO se guardan en git:
 *
 *  1. Copia el runtime WASM de @mediapipe/tasks-vision a public/mediapipe/wasm
 *     (se sirve desde el mismo dominio → funciona offline y sin CORS).
 *  2. Con --models, descarga los modelos a public/models y escribe
 *     public/models/manifest.json, que la app lee para saber qué hay disponible.
 *
 * Uso:  node scripts/prepare-assets.mjs [--models] [--force] [--strict]
 *   --force   vuelve a descargar aunque el archivo ya exista
 *   --strict  termina con error si falta algún modelo (por defecto solo avisa)
 */
import { existsSync } from 'node:fs';
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const args = new Set(process.argv.slice(2));
const log = (msg) => console.log(`[assets] ${msg}`);
const warn = (msg) => console.warn(`[assets] ⚠ ${msg}`);

// ───────────────────────────── 1. WASM ─────────────────────────────
const wasmSrc = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm');
const wasmDst = join(root, 'public', 'mediapipe', 'wasm');
if (existsSync(wasmSrc)) {
  await rm(wasmDst, { recursive: true, force: true });
  await mkdir(wasmDst, { recursive: true });
  await cp(wasmSrc, wasmDst, { recursive: true });
  log('Runtime WASM de MediaPipe copiado a public/mediapipe/wasm');
} else {
  warn('No se encontró @mediapipe/tasks-vision/wasm. Ejecuta "npm install" primero.');
}

if (!args.has('--models')) process.exit(0);

// ───────────────────────────── 2. Modelos ─────────────────────────────
const modelsDir = join(root, 'public', 'models');
await mkdir(modelsDir, { recursive: true });

/** Candidatos por tarea, en orden de preferencia. */
const CANDIDATES = {
  pose: [
    {
      id: 'mediapipe-pose-landmarker-full',
      file: 'pose_landmarker_full.task',
      url: 'https://storage.googleapis.com/mediapipe-models/pose_landmarker/pose_landmarker_full/float16/latest/pose_landmarker_full.task',
      kind: 'task',
      license: 'Apache-2.0',
    },
  ],
  food: [
    {
      // Clasificador de comida de Google (MobileNet V1, 2023 platos). Requiere metadatos para MediaPipe.
      id: 'aiy-food-v1',
      file: 'aiy_food_v1.tflite',
      url: 'https://tfhub.dev/google/lite-model/aiy/vision/classifier/food_V1/1?lite-format=tflite',
      kind: 'tflite',
      requireMetadata: true,
      domain: 'food',
      license: 'Apache-2.0',
    },
    {
      // Respaldo garantizado: clasificador general de MediaPipe (ImageNet, incluye alimentos comunes).
      id: 'mediapipe-efficientnet-lite0',
      file: 'efficientnet_lite0.tflite',
      url: 'https://storage.googleapis.com/mediapipe-models/image_classifier/efficientnet_lite0/float32/1/efficientnet_lite0.tflite',
      kind: 'tflite',
      requireMetadata: true,
      domain: 'general',
      license: 'Apache-2.0',
    },
  ],
};

/** Comprueba que el archivo sea lo que dice ser. */
function validate(buf, candidate) {
  if (buf.length < 200_000) return 'archivo demasiado pequeño';
  // Firma ZIP "PK\x03\x04" en los primeros bytes (algunos .task llevan un pequeño relleno inicial).
  const isZip = buf.subarray(0, 64).includes(Buffer.from([0x50, 0x4b, 0x03, 0x04]));
  const isTflite = buf.toString('latin1', 4, 8) === 'TFL3';
  const head = buf.subarray(0, 8).toString('hex');
  if (candidate.kind === 'task') {
    // Un .task de MediaPipe puede ser un ZIP (paquete clásico) o un FlatBuffer TFLite con los submodelos dentro.
    return isZip || isTflite ? null : `no es un paquete .task de MediaPipe (cabecera ${head})`;
  }
  if (!isTflite) return `no es un modelo TFLite (cabecera ${head})`;
  if (candidate.requireMetadata && !buf.includes('TFLITE_METADATA')) {
    return 'el modelo no incluye metadatos (MediaPipe los necesita para las etiquetas)';
  }
  return null;
}

async function download(candidate) {
  const target = join(modelsDir, candidate.file);
  if (existsSync(target) && !args.has('--force')) {
    const problem = validate(await readFile(target), candidate);
    if (!problem) {
      log(`${candidate.id}: ya existe, se reutiliza`);
      return true;
    }
  }
  log(`${candidate.id}: descargando…`);
  try {
    const res = await fetch(candidate.url, { redirect: 'follow' });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const problem = validate(buf, candidate);
    if (problem) throw new Error(problem);
    await writeFile(target, buf);
    log(`${candidate.id}: ${(buf.length / 1_048_576).toFixed(1)} MB`);
    return true;
  } catch (e) {
    warn(`${candidate.id}: ${e instanceof Error ? e.message : e}`);
    return false;
  }
}

const manifest = { generatedAt: new Date().toISOString(), pose: null, food: null };
for (const task of /** @type {const} */ (['pose', 'food'])) {
  for (const candidate of CANDIDATES[task]) {
    if (await download(candidate)) {
      const { url: _url, requireMetadata: _rm, ...entry } = candidate;
      manifest[task] = entry;
      break;
    }
  }
  if (!manifest[task]) warn(`No hay modelo de "${task}". La app ofrecerá importarlo manualmente.`);
}

await writeFile(join(modelsDir, 'manifest.json'), JSON.stringify(manifest, null, 2));
log('public/models/manifest.json actualizado');

if (args.has('--strict') && (!manifest.pose || !manifest.food)) process.exit(1);
