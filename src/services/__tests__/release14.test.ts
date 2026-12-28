import { newEntry } from '../../core/checkIn';
import { addDays } from '../../core/dateUtils';
import type { Snapshot } from '../../core/kage';
import { addMeal } from '../../db/repositories';
import { createInitializedDb, createTestDb } from '../../db/testing/testDb';
import { fillWeek } from '../../features/planner/ideas';
import { emptyWeek, slot } from '../../features/planner/week';
import { weekText } from '../../features/progress/WeekReport';
import { commitLink, disconnect } from '../kageSync';
import { loadWeek, logPlanned, saveWeek, undoPlanned } from '../planner';
import { writeCheckIn } from '../progress';
import { logWater } from '../water';
import { acceptMenu, loadCalendar, previewMenu } from '../weekView';

const start = '2026-12-28';
const second = addDays(start, 1);
const third = addDays(start, 2);
const end = '2027-01-03';
const session = { activity: 'boxing', seconds: 1800, sessions: 1, rounds: 4, sets: 2, rope: 90, partial: 0 } as const;
const link: Snapshot = {
  plan: ['atBox', 'libre', 'casaB', 'libre', 'casaC', 'atPies', 'libre'],
  days: { [start]: session },
};

test('una semana de lunes a domingo puede cruzar de año sin arrastrar otras fechas', async () => {
  const db = createTestDb();
  try {
    for (const date of ['2026-12-27', start, end, '2027-01-04']) await logWater(db, date, 250);
    const week = await loadCalendar(db, '2027-01-01', end);
    expect([week.start, week.end, week.days.length]).toEqual([start, end, 7]);
    expect(week.summary?.stats.water).toEqual({ count: 2, value: 250 });
    expect(week.comparison.unknown).toBe(7);
    expect(weekText(week)).toContain('Agua registrada · 500 ml');
  } finally { await db.delete(); }
});

test('anotar solo bienestar no duplica actividad y el dato manual de duración tiene prioridad', async () => {
  const db = createTestDb();
  try {
    await commitLink(db, link, false);
    await writeCheckIn(db, { ...newEntry(start), sleep_min: 480, notes: 'Privado' }, false, start);
    const week = await loadCalendar(db, start, start);
    expect(week.summary?.minutes).toBe(30);
    expect(week.days[0]?.info.source).toBe('KAGE');
    await writeCheckIn(db, { ...week.days[0]!.entry!, activity: 'strength', duration_min: 45 }, false, start);
    const manual = await loadCalendar(db, start, start);
    expect(manual.summary).toMatchObject({ training: 1, minutes: 45 });
    expect(manual.days[0]?.info.source).toBe('Manual');
    expect(weekText(manual)).not.toContain('Privado');
    expect(weekText(manual)).toContain('Fuerza | Manual | 45 min');
    expect(manual.summary?.kage.seconds).toBe(1800);
  } finally { await db.delete(); }
});

test('comparación por indicador separa descanso explícito, ausencia de registro y días futuros', async () => {
  const db = createTestDb();
  try {
    await commitLink(db, link, false);
    await writeCheckIn(db, { ...newEntry(second), activity: 'rest', recovery: 4 }, false, third);
    await logWater(db, start, 350);
    await logWater(db, start, 400);
    await logWater(db, third, 500);
    const week = await loadCalendar(db, start, third);
    expect(week.comparison).toMatchObject({ active: 1, rest: 1, unknown: 1 });
    expect(week.comparison.rows.find(r => r.metric === 'water')).toMatchObject({
      active: { count: 1, value: 750 }, rest: { count: 0, value: null },
    });
    expect(week.comparison.rows.find(r => r.metric === 'recovery')?.rest.value).toBe(4);
    expect(week.days[4]?.info.plan).toBe('Fuerza y coordinación');
    expect(week.days[4]?.info.actual).toBeNull();
    expect((await loadCalendar(db, start, '2026-12-27')).summary).toBeNull();
  } finally { await db.delete(); }
});

test('el informe no filtra nombres de alimentos y cuenta cada horario solo una vez', async () => {
  const db = await createInitializedDb();
  try {
    for (let i = 0; i < 2; i++) await addMeal(db, {
      date: start, mealType: 'lunch', foodId: null, foodName: 'Nombre privado ' + i, grams: null,
      kcal: 100, proteinG: 3, carbsG: 18, fatG: 2, entryMethod: 'quick_add',
    });
    const data = await loadCalendar(db, start, start);
    expect(data.days[0]?.meals[1]?.items).toHaveLength(2);
    expect(data.summary?.totalMeals).toBe(1);
    expect(data.loggedMenu).toBe(0);
    expect(weekText(data)).not.toContain('Nombre privado');
    const draft = await previewMenu(db, start, start);
    expect(draft.proposal.meals[slot(start, 'lunch')]).toBeUndefined();
    expect(Object.keys(draft.proposal.meals)).toHaveLength(27);
  } finally { await db.delete(); }
});

test('la propuesta adapta los snacks de actividad y descanso y solo escribe al confirmar', async () => {
  const db = await createInitializedDb();
  try {
    await commitLink(db, link, false);
    const draft = await previewMenu(db, start, start);
    expect(draft.proposal.training).toEqual([start, third, '2027-01-01', '2027-01-02']);
    expect(draft.proposal.meals[slot(start, 'snack')]?.name).toMatch(/Guineo|Manzana|Verde/);
    expect(draft.proposal.meals[slot(second, 'snack')]?.name).toMatch(/Batido|Tostada|Fruta/);
    expect(await db.meal_weeks.count()).toBe(0);
    await acceptMenu(db, draft, start);
    expect((await loadCalendar(db, start, start)).menuCount).toBe(28);
    expect(await db.daily_meals.count()).toBe(0);
    expect(await db.pantry_moves.count()).toBe(0);
    expect((await previewMenu(db, start, start)).changes).toEqual([]);
  } finally { await db.delete(); }
});

test('conserva el pasado, snacks editados y platos registrados aunque cambie el plan', async () => {
  const db = await createInitializedDb();
  try {
    const menu = await loadWeek(db, start);
    const week = fillWeek(start, emptyWeek(), menu.foods);
    const snack = slot('2027-01-01', 'snack');
    week.meals[snack] = { ...week.meals[snack]!, automatic: false, name: 'Personal' };
    await saveWeek(db, start, week);
    const saved = await loadWeek(db, start);
    await logPlanned(db, third, 'snack', saved.revision, third);
    await commitLink(db, link, false);
    const draft = await previewMenu(db, start, third);
    expect(draft.proposal.training).not.toContain(start);
    expect(draft.proposal.meals[snack]?.name).toBe('Personal');
    expect(draft.proposal.meals[slot(third, 'snack')]).toEqual(week.meals[slot(third, 'snack')]);
    const before = await loadCalendar(db, third, third);
    expect(before.loggedMenu).toBe(1);
    expect(weekText(before)).not.toContain('Personal');
    await undoPlanned(db, third, 'snack', (await loadWeek(db, start)).entries.get(slot(third, 'snack'))!);
    expect((await loadCalendar(db, third, third)).loggedMenu).toBe(0);
  } finally { await db.delete(); }
});

test('impide sobrescribir una modificación concurrente y descarta propuestas de otro día', async () => {
  const db = await createInitializedDb();
  try {
    const draft = await previewMenu(db, start, start);
    await expect(acceptMenu(db, draft, second)).rejects.toThrow(/propuesta/);
    await saveWeek(db, start, { ...emptyWeek(), training: [third] });
    await expect(acceptMenu(db, draft, start)).rejects.toThrow(/propuesta/);
    expect((await loadWeek(db, start)).week.training).toEqual([third]);
  } finally { await db.delete(); }
});

test('desvincular no borra el menú ni las mediciones, ni inventa un descanso', async () => {
  const db = await createInitializedDb();
  try {
    await commitLink(db, link, false);
    await acceptMenu(db, await previewMenu(db, start, start), start);
    await logWater(db, start, 200);
    await disconnect(db, (await db.kage_link.get(1))!.synced_at, true);
    const week = await loadCalendar(db, start, start);
    expect(week.linked).toBe(false);
    expect(week.days[0]?.water).toBe(200);
    expect(week.menuCount).toBe(28);
    expect(week.comparison).toMatchObject({ active: 0, rest: 0, unknown: 1 });
  } finally { await db.delete(); }
});
