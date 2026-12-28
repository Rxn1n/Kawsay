import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MeasurementChart } from '../../features/body/MeasurementChart';
import { createBackup, parseBackup, restoreBackup } from '../../db/backup';
import { createInitializedDb } from '../../db/testing/testDb';
import { getLatestCalibration, listAssessments } from '../../db/repositories';
import { methodOf, trend, type Reading } from '../../features/body/trend';
import { completeOnboarding } from '../planService';
import { saveBodyEstimate } from '../bodyService';

const today = '2026-12-27';
const scan = { neckCm: 38, waistCm: 80, hipCm: 94, frontCoverage: 82, sideCoverage: 75, calibrated: true };
const estimate = { method: 'photo', bodyFatPct: 20, lowPct: 14, highPct: 26, uncertaintyPct: 6 } as const;
async function setup() {
  const db = await createInitializedDb();
  await completeOnboarding(db, {
    age: 30, sex: 'male', heightCm: 180, weightKg: 80, activityLevel: 'moderate', goal: 'maintain', bodyFat: null,
  }, '2026-12-01');
  await saveBodyEstimate(db, estimate, { scan, neckCm: 38, waistCm: 88, hipCm: 94 }, today);
  return db;
}

test('la cinta compara la lectura original, separa modalidades y prefiere el mismo día', async () => {
  const db = await setup();
  await saveBodyEstimate(db, estimate, { neckCm: 37, waistCm: 78, measuredOn: '2026-12-26' }, today);
  await saveBodyEstimate(db, { ...estimate, method: 'navy' }, { neckCm: 38, waistCm: 88 }, today);
  expect(await getLatestCalibration(db, 'dual')).toMatchObject({ waist: 1.1, view: 'dual' });
  expect(await getLatestCalibration(db)).toBeNull();
  await saveBodyEstimate(db, { ...estimate, method: 'navy' }, { neckCm: 37, waistCm: 78, measuredOn: '2026-12-26' }, today);
  expect((await getLatestCalibration(db))?.waist).toBe(1);
  expect((await getLatestCalibration(db, 'dual'))?.waist).toBe(1.1);
});

test('respaldo de escáner, formato antiguo y rechazo de campos de imagen', async () => {
  const db = await setup();
  const backup = parseBackup(JSON.stringify(await createBackup(db)));
  await restoreBackup(db, backup);
  expect((await listAssessments(db))[0]?.scan).toEqual(scan);
  const row = backup.tables.body_assessments[0]!;
  row.scan_json = JSON.stringify({ ...scan, previewUrl: 'foto' });
  await expect(restoreBackup(db, backup)).rejects.toThrow();
  expect((await listAssessments(db))[0]?.scan).toEqual(scan);
  delete row.scan_json;
  await restoreBackup(db, parseBackup(JSON.stringify(backup)));
  expect((await listAssessments(db))[0]?.scan).toBeNull();
});

test('el gráfico separa métodos, fechas y ajustes, conservando el último registro de cada día', () => {
  const r: Reading = { date: today, id: 1, method: 'photo', scan, waistCm: 90, neckCm: 37, hipCm: null };
  const rows: Reading[] = [
    { ...r, id: 2, waistCm: 88 }, r,
    { ...r, id: 3, scan: { ...scan, calibrated: false } },
    { ...r, id: 4, date: '2026-11-28' },
    { ...r, id: 5, date: '2026-11-27' },
    { ...r, id: 6, date: '2026-12-28' },
    { ...r, id: 7, scan: null },
  ];
  expect(trend(rows, today, 30, 'dualTape', 'waistCm').map(p => p.id)).toEqual([4, 2]);
  expect(trend(rows, today, 0, 'dualTape', 'neckCm').map(p => p.id)).toEqual([5, 4, 2]);
  expect(trend(rows, today, 90, 'dualTape', 'hipCm')).toEqual([]);
  expect(trend(rows, today, 90, 'dual', 'waistCm')).toHaveLength(1);
  expect(methodOf({ ...r, scan: null })).toBe('legacy');
  expect(methodOf({ ...r, scan: { ...scan, sideCoverage: null } })).toBe('frontTape');
  expect(methodOf({ ...r, method: 'navy' })).toBe('tape');
});

test('el gráfico se renderiza con un día, varios valores constantes y sin registros', () => {
  const row: Reading = { date: today, id: 1, method: 'photo', scan, waistCm: 90, neckCm: 37, hipCm: null };
  const render = (rows: Reading[]) => renderToStaticMarkup(createElement(MeasurementChart, { rows, today }));
  expect(render([])).toBe('');
  expect(render([row])).toContain('otro día');
  const chart = render([row, { ...row, id: 2, date: '2026-12-20' }]);
  expect(chart).toContain('<polyline');
  expect(chart).toContain('2026-12-20');
  expect(chart).not.toMatch(/NaN|Infinity/);
});
