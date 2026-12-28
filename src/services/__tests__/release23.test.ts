import { afterEach, expect, it, vi } from 'vitest';
import { addDays } from '../../core/dateUtils';
import { initDatabase } from '../../db/seed';
import { createTestDb } from '../../db/testing/testDb';
import { addMeal, saveNewProfile, upsertWeight } from '../../db/repositories';
import { createBackup, prepareBackup, restoreBackup } from '../../db/backup';
import { describeError, resilient } from '../../db/resilience';
import { loadDashboardData } from '../dashboardService';
import { inspectOffline, modelFile, prepareOffline } from '../offline';

vi.mock('../vision/mediapipe', () => ({
  getFileset: async () => ({
    wasmLoaderPath: import.meta.env.BASE_URL + 'mediapipe/wasm/test.js',
    wasmBinaryPath: import.meta.env.BASE_URL + 'mediapipe/wasm/test.wasm',
  }),
}));

const day = '2026-11-29';
const db = createTestDb();
afterEach(async () => {
  vi.unstubAllGlobals();
  await db.delete();
});
async function populate() {
  await initDatabase(db);
  await saveNewProfile(db, { sex: 'male', birthDate: '1990-01-15', heightCm: 178,
    activityLevel: 'moderate', goal: 'maintain', goalStartedOn: '2026-11-01' });
  await upsertWeight(db, day, 75.3);
  await addMeal(db, { date: day, mealType: 'lunch', foodId: null, foodName: 'Prueba', grams: 90,
    entryMethod: 'search', kcal: 100, proteinG: 4, carbsG: 12, fatG: 4 });
}
it('comparte el arranque y admite una apertura posterior', async () => {
  const first = initDatabase(db);
  expect(initDatabase(db)).toBe(first);
  await expect(first).resolves.toBe(true);
  expect(initDatabase(db)).not.toBe(first);
  await initDatabase(db);
});
it('mantiene rachas largas sin duplicar días ni ampliar los totales semanales', async () => {
  await populate();
  const row = (await db.daily_meals.toArray())[0]!;
  await db.daily_meals.bulkAdd(Array.from({ length: 201 }, (_, i) => ({
    ...row, id: i + 10, request_id: null, eaten_on: addDays(day, -i),
  })));
  const data = await loadDashboardData(db, day);
  expect(data).toMatchObject({ streak: 201, todayWeightKg: 75.3, mealStats: { days: 7, entries: 8 } });
  expect(data?.meals).toHaveLength(2);
  expect(data?.week.at(-1)?.kcal).toBe(200);
  await db.daily_meals.where('eaten_on').equals(day).delete();
  expect((await loadDashboardData(db, day))?.streak).toBe(200);
  await db.daily_meals.where('eaten_on').equals(addDays(day, -7)).delete();
  expect((await loadDashboardData(db, day))?.streak).toBe(6);
  await db.daily_meals.where('eaten_on').equals(addDays(day, -1)).delete();
  expect((await loadDashboardData(db, day))?.streak).toBe(0);
});
it('rechaza claves duplicadas antes de sustituir los registros', async () => {
  await populate();
  const copy = await createBackup(db);
  expect(() => prepareBackup(copy)).not.toThrow();
  const weight = copy.tables.weight_logs[0]!;
  copy.tables.weight_logs.push({ ...weight, id: 500 });
  expect(() => prepareBackup(copy)).toThrow(/logged_on/);
  await expect(restoreBackup(db, copy)).rejects.toThrow(/duplicado/);
  expect(await db.weight_logs.count()).toBe(1);
  copy.tables.weight_logs.pop();
  copy.tables.daily_meals.push({ ...copy.tables.daily_meals[0]! });
  expect(() => prepareBackup(copy)).toThrow(/duplicado/);
  expect(await db.daily_meals.count()).toBe(1);
});
it('detecta cuota agotada en un error anidado sin volver a escribir', async () => {
  const err = { name: 'UnknownError', failures: [{ inner: { name: 'QuotaExceededError' } }] };
  const write = vi.fn().mockRejectedValue(err);
  await expect(resilient(write, { database: db })).rejects.toBe(err);
  expect(write).toHaveBeenCalledTimes(1);
  expect(describeError(err)).toMatch(/espacio/);
});
it('solo usa modelos del directorio de la aplicación', () => {
  for (const file of ['../otro.task', 'https://otro.test/file.task', 'x.js', 'x.tflite?otra']) {
    expect(modelFile({ food: { file } }, 'food')).toBeNull();
  }
  expect(modelFile({ food: { file: 'test.tflite' } }, 'food')).toMatch(/models\/test.tflite$/);
});
function mockStorage() {
  const origin = 'https://kawsay.test';
  const entries = new Map<string, Response>();
  vi.stubGlobal('location', { origin });
  vi.stubGlobal('document', { baseURI: origin + '/' });
  vi.stubGlobal('navigator', { serviceWorker: { controller: {} } });
  vi.stubGlobal('caches', {
    keys: async () => [],
    match: async (key: string, opts: MultiCacheQueryOptions) => entries.get(opts.cacheName + key)?.clone(),
    open: async (name: string) => ({ put: async (key: string, res: Response) => entries.set(name + key, res) }),
  });
  const fetcher = vi.fn(async (url: string) => url.endsWith('manifest.json')
    ? Response.json({ food: { file: 'local.tflite' }, pose: { file: 'local.task' } })
    : new Response('prueba'));
  vi.stubGlobal('fetch', fetcher);
  return fetcher;
}
it('prepara solo el modelo solicitado y reutiliza los archivos compartidos', async () => {
  await db.open();
  const fetcher = mockStorage();
  const signal = new AbortController().signal;
  expect((await inspectOffline(db)).ready.food).toBe(false);
  expect((await prepareOffline(db, 'food', signal, vi.fn())).ready).toEqual({ food: true, pose: false });
  await prepareOffline(db, 'food', signal, vi.fn());
  expect(fetcher).toHaveBeenCalledTimes(4);
  expect((await prepareOffline(db, 'pose', signal, vi.fn())).ready.pose).toBe(true);
  expect(fetcher).toHaveBeenCalledTimes(5);
});
it('no anuncia disponibilidad con HTML, descarga cancelada o caché bloqueada', async () => {
  await db.open();
  const fetcher = mockStorage();
  const controller = new AbortController();
  fetcher.mockResolvedValueOnce(new Response('fallo', { headers: { 'Content-Type': 'text/html' } }));
  await expect(prepareOffline(db, 'food', controller.signal, vi.fn())).rejects.toThrow(/archivo/);
  controller.abort();
  await expect(prepareOffline(db, 'food', controller.signal, vi.fn())).rejects.toThrow();
  expect(fetcher).toHaveBeenCalledTimes(1);
  vi.stubGlobal('caches', { keys: async () => { throw Error('bloqueada'); } });
  expect(await inspectOffline(db)).toMatchObject({ cache: false, ready: { food: false, pose: false } });
});
