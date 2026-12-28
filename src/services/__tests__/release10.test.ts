import Dexie from 'dexie';
import { vi } from 'vitest';
import { newEntry } from '../../core/checkIn';
import { decodeSnapshot, parseKage, scheduledFocus, totals } from '../../core/kage';
import { createBackup, parseBackup, resetAllData, restoreBackup } from '../../db/backup';
import { KawsayDB, V5 as SCHEMA } from '../../db/db';
import { createInitializedDb, createTestDb } from '../../db/testing/testDb';
import { applyKageWeek, fillWeek } from '../../features/planner/ideas';
import { emptyWeek, monday, slot } from '../../features/planner/week';
import { reportText } from '../../features/progress/report';
import { commitLink, differences, disconnect, syncLocal } from '../kageSync';
import { completeOnboarding } from '../planService';
import { loadWeek } from '../planner';
import { loadProgress, writeCheckIn } from '../progress';

const date = '2026-12-21';
const start = monday(date);
const session = {
  id: 'casa_1', fecha: date, inicio: 100, fin: 1800100, notas: 'Nota privada',
  fuerza: [{ series: [{ hecha: true, valor: 8 }, { hecha: false, valor: 8 }, { hecha: true, valor: 0 }] }],
  saco: { asaltosHechos: 3, asaltoS: 90 }, abs: { rondasHechas: 1 },
};
const extra = {
  id: 'x1', fecha: date, tipo: 'cardio', sesionId: session.id, rutinaId: 'cierre-cuerda',
  activo: 90, segundos: 120, cuerdaS: 90, completo: true,
};
const dojo = { id: 'x2', fecha: date, tipo: 'dojo', segundos: 600, asaltos: 2, completo: false };
const state = {
  v: 1, sesiones: [session], extras: [extra], activa: { ...session, id: 'active' },
  kage: { descansos: ['2026-12-22'] }, ajustes: { ytKey: 'secreto' }, pesos: [{ kg: 81 }],
};
const json = (datos: unknown) => JSON.stringify({ app: 'rxn-kage', version: '3.0.0', datos });
const source = () => parseKage(json(state));

test('el JSON y la lectura local generan el mismo resumen sin datos ajenos a la integración', () => {
  const data = source();
  expect(data).toEqual(parseKage(JSON.stringify(state), true));
  expect(JSON.stringify(data)).not.toMatch(/secreto|Nota privada|pesos|ytKey|casa_1|active/);
  expect(data.days[date]).toEqual({ activity: 'mixed', sessions: 1, seconds: 1800, sets: 1, rounds: 3, rope: 90, partial: 0 });
  expect(data.days['2026-12-22']?.activity).toBe('rest');
  expect(scheduledFocus(data, date)).toBe('casaA');
  expect(scheduledFocus(data, '2026-12-22')).toBe('libre');
});

test('los extras independientes cuentan su tiempo, los vinculados solo añaden detalle', () => {
  const updated = parseKage(json({ ...state, extras: [extra, dojo] }));
  expect(updated.days[date]).toMatchObject({ sessions: 2, seconds: 2400, rounds: 5, partial: 1 });
  expect(totals(Object.values(updated.days)).sets).toBe(1);
  expect(differences(source(), updated)).toMatchObject({ added: 0, updated: 1, removed: 0 });
  expect(differences(updated, source()).reduced).toBe(true);
  expect(parseKage(json({ ...state, sesiones: [] })).days[date]).toMatchObject({ activity: 'rope', seconds: 120 });
});

test('omite sesiones sin trabajo y recupera extras antiguos con marca de tiempo', () => {
  const result = parseKage(json({ ...state, sesiones: [{ ...session, fuerza: [], saco: {}, abs: null }],
    extras: [{ ...dojo, id: undefined, ts: 123456789 }] }));
  expect(result.days[date]).toMatchObject({ activity: 'boxing', seconds: 600, sessions: 1 });
});

test('el lector rechaza archivos ajenos, duplicados, fechas y duraciones inválidas', () => {
  for (const text of [
    'no es JSON', JSON.stringify(state), JSON.stringify({ app: 'kawsay', datos: state }),
    json({ ...state, sesiones: [session, session] }), json({ ...state, extras: [dojo, dojo] }),
    json({ ...state, sesiones: [{ ...session, fecha: '2026-02-29' }] }),
    json({ ...state, kage: { plan: ['libre'], descansos: [] } }),
    json({ ...state, extras: [{ ...dojo, segundos: -1 }] }),
    json({ ...state, extras: [{ ...extra, cuerdaS: 200 }] }),
    json({ ...state, sesiones: [{ ...session, fin: 5 }] }),
  ]) expect(() => parseKage(text)).toThrow();
});

test('reimportar reemplaza solo el resumen y evita pisar una edición de otra pestaña', async () => {
  const db = createTestDb();
  await commitLink(db, source(), false);
  const first = (await db.kage_link.get(1))!;
  await commitLink(db, source(), false, first.synced_at);
  await expect(commitLink(db, source(), false, first.synced_at)).rejects.toThrow(/cambiaron/);
  expect(await db.kage_link.count()).toBe(1);
  const { current } = await loadProgress(db, date, 7);
  expect(current.kage.sessions).toBe(1);
  expect(current.minutes).toBe(30);
  expect(await db.check_ins.count()).toBe(0);
});

test('el enlace solo lee con consentimiento y conserva la última copia si hay pérdida o corrupción', async () => {
  const db = createTestDb();
  const read = vi.fn(() => JSON.stringify({ ...state, extras: [extra, dojo] }));
  await syncLocal(db, read);
  await commitLink(db, source(), false);
  await syncLocal(db, read);
  expect(read).not.toHaveBeenCalled();
  await db.kage_link.update(1, { automatic: true });
  await syncLocal(db, read);
  expect(read).toHaveBeenCalledOnce();
  const updated = (await db.kage_link.get(1))!;
  expect(decodeSnapshot(updated.snapshot).days[date]?.seconds).toBe(2400);
  for (const [input, issue] of [[null, 'missing'], ['{', 'invalid'], [JSON.stringify(state), 'review']] as const) {
    await syncLocal(db, () => input);
    expect(await db.kage_link.get(1)).toMatchObject({ issue, snapshot: updated.snapshot });
  }
  await disconnect(db, updated.synced_at, false);
  await syncLocal(db, read);
  expect(read).toHaveBeenCalledOnce();
});

test('la actividad manual tiene prioridad y desvincular conserva el bienestar', async () => {
  const db = createTestDb();
  await commitLink(db, source(), false);
  await writeCheckIn(db, { ...newEntry(date), sleep_min: 480, recovery: 4 }, false, date);
  const initial = await loadProgress(db, date, 7);
  expect(initial.current.stats.duration).toEqual({ value: 30, count: 1 });
  expect(initial.current.kage.recovery.value).toBe(4);
  expect(reportText(initial)).toContain('Sesión mixta (KAGE)');
  const entry = (await db.check_ins.get(date))!;
  await writeCheckIn(db, { ...entry, activity: 'strength', duration_min: 50 }, false, date);
  const manual = await loadProgress(db, date, 7);
  expect(manual.current.minutes).toBe(50);
  expect(manual.current.training).toBe(1);
  expect(manual.current.kage.seconds).toBe(1800);
  await disconnect(db, (await db.kage_link.get(1))!.synced_at, true);
  expect(await db.kage_link.count()).toBe(0);
  expect((await db.check_ins.get(date))?.recovery).toBe(4);
});

test('la semana respeta el pasado, los descansos y el snack personalizado o registrado', async () => {
  const db = await createInitializedDb();
  const { foods } = await loadWeek(db, start);
  const week = fillWeek(start, emptyWeek(), foods);
  const custom = slot('2026-12-23', 'snack');
  const registered = slot('2026-12-25', 'snack');
  week.meals[custom]!.automatic = false;
  const result = applyKageWeek(start, week, source(), foods, new Set([registered]), '2026-12-22');
  expect(result.training).toEqual(['2026-12-23', '2026-12-25', '2026-12-26']);
  expect(result.meals[custom]).toEqual(week.meals[custom]);
  expect(result.meals[registered]).toEqual(week.meals[registered]);
  expect(result.meals[slot('2026-12-26', 'snack')]).not.toEqual(week.meals[slot('2026-12-26', 'snack')]);
});

test('la copia de Kawsay no transfiere permisos y admite el formato v4', async () => {
  const db = await createInitializedDb();
  await completeOnboarding(db, { age: 17, sex: 'male', heightCm: 170, weightKg: 65, activityLevel: 'moderate',
    goal: 'maintain', bodyFat: null }, '2026-11-01');
  await commitLink(db, source(), false);
  await db.kage_link.update(1, { automatic: true });
  const backup = await createBackup(db);
  expect(backup.schemaVersion).toBe(6);
  expect(backup.tables.kage_link[0]).not.toHaveProperty('automatic');
  await resetAllData(db);
  expect(await db.kage_link.count()).toBe(0);
  backup.tables.kage_link[0]!.automatic = 1;
  await restoreBackup(db, parseBackup(JSON.stringify(backup)));
  expect((await db.kage_link.get(1))?.automatic).toBeFalsy();
  expect((await loadProgress(db, date, 7)).current.kage.sessions).toBe(1);
  const bad = structuredClone(backup);
  bad.tables.kage_link[0]!.snapshot = '{}';
  await expect(restoreBackup(db, bad)).rejects.toThrow();
  expect(await db.kage_link.count()).toBe(1);
  const old = JSON.parse(JSON.stringify(backup));
  delete old.tables.kage_link;
  expect(() => parseBackup(JSON.stringify(old))).toThrow();
  old.schemaVersion = 4;
  await restoreBackup(db, parseBackup(JSON.stringify(old)));
  expect(await db.kage_link.count()).toBe(0);
});

test('la migración desde v4 conserva los registros diarios', async () => {
  const name = 'kage-v4-' + Date.now();
  const { kage_link, ...v4 } = SCHEMA;
  expect(kage_link).toBe('id');
  const old = new Dexie(name);
  old.version(4).stores(v4);
  await old.table('check_ins').add({ ...newEntry(date), recovery: 5, revision: 1 });
  old.close();
  const db = new KawsayDB(name);
  await db.open();
  expect((await db.check_ins.get(date))?.recovery).toBe(5);
  expect(await db.kage_link.count()).toBe(0);
  await db.delete();
});
