import { newEntry } from '../../core/checkIn';
import { calendarText, dueReminders, enabledIds, readReminders, validateSchedule } from '../../core/reminders';
import { createInitializedDb } from '../../db/testing/testDb';
import { addMeal } from '../../db/repositories';
import { emptyWeek, slot } from '../../features/planner/week';
import { loadParts } from '../../features/food/combinations';
import { dailyAssistant, freeLots, planIdea } from '../assistant';
import { commitLink } from '../kageSync';
import { saveLot } from '../pantry';
import { writeCheckIn } from '../progress';
import { loadWeek } from '../planner';

const day = '2026-12-28';
const next = '2026-12-29';
const config = () => {
  const state = readReminders(null);
  state.schedule.lunch.enabled = true;
  state.schedule.water1.enabled = true;
  return state;
};

test('los avisos son opcionales y rechazan horas imposibles y estructuras incompletas', () => {
  for (const raw of [null, '{', 'false', '{"schedule":{"lunch":{"enabled":true,"time":"29:01"}}}']) {
    expect(enabledIds(readReminders(raw).schedule)).toEqual([]);
  }
  const { schedule } = config();
  schedule.water2 = { ...schedule.water1 };
  expect(() => validateSchedule(schedule)).toThrow(/distintas/);
  schedule.water2.time = '25:00';
  expect(() => validateSchedule(schedule)).toThrow(/hora/);
});

test('el aviso solo dura 90 minutos y un registro de esa comida lo oculta', () => {
  const state = config();
  const due = (time: string) => dueReminders(state, new Date(day + 'T' + time), new Set(), []);
  expect(due('12:59')).toEqual([]);
  expect(due('13:00')).toEqual(['lunch']);
  expect(due('14:29')).toEqual(['lunch']);
  expect(due('14:30')).toEqual([]);
  expect(dueReminders(state, new Date(day + 'T13:20'), new Set(['lunch']), [])).toEqual([]);
});

test('el agua respeta la ventana local y descarta registros posteriores al reloj', () => {
  const now = new Date(day + 'T10:02');
  const due = (time: string) => dueReminders(config(), now, new Set(), [Date.parse(day + 'T' + time)]);
  expect(due('09:29')).toEqual(['water1']);
  expect(due('09:30')).toEqual([]);
  expect(due('10:01')).toEqual([]);
  expect(due('10:03')).toEqual(['water1']);
});

test('posponer y omitir no afectan el día siguiente ni otro horario', () => {
  const state = config();
  state.dismissed.lunch = { date: day, time: '13:00', until: Date.parse(day + 'T13:10') };
  const due = (stamp: string) => dueReminders(readReminders(JSON.stringify(state)), new Date(stamp), new Set(), []);
  expect(due(day + 'T13:09')).toEqual([]);
  expect(due(day + 'T13:10')).toEqual(['lunch']);
  state.dismissed.lunch.until = 0;
  expect(due(day + 'T13:11')).toEqual([]);
  expect(due(next + 'T13:11')).toEqual(['lunch']);
  state.schedule.lunch.time = '13:05';
  expect(due(day + 'T13:11')).toEqual(['lunch']);
});

test('el calendario contiene solo eventos activos, en hora local y con cambio de año', () => {
  const now = new Date('2026-12-31T12:00');
  const text = calendarText(config().schedule, now);
  expect(text).toContain('DTSTART:20270101T100000');
  expect(text).toContain('DTSTART:20261231T130000');
  expect(text.match(/BEGIN:VALARM/g)).toHaveLength(2);
  expect(text.match(/RRULE:FREQ=DAILY/g)).toHaveLength(2);
  expect(text).not.toMatch(/Cena|Snack|Desayuno|food_id|KAGE/);
  expect(text.endsWith('END:VCALENDAR\r\n')).toBe(true);
  expect(() => calendarText(readReminders(null).schedule, now)).toThrow(/Activa/);
});

test('reserva según la fecha del menú sin contar un plato ya registrado ni un lote vencido', () => {
  const week = emptyWeek();
  week.meals[slot(next, 'lunch')] = { name: 'Prueba', note: '', items: [{ foodId: 1, grams: 120.5 }] };
  const lots = [
    { id: 'ayer', food_id: 1, grams: 300, expires: '2026-12-27' },
    { id: 'hoy', food_id: 1, grams: 70, expires: day },
    { id: 'otro', food_id: 1, grams: 140, expires: null },
  ];
  expect(freeLots(week, lots, new Set(), day).map(l => l.grams)).toEqual([70, 19.5]);
  expect(freeLots(week, lots, new Set([slot(next, 'lunch')]), day).map(l => l.grams)).toEqual([70, 140]);
  expect(lots[2]?.grams).toBe(140);
});

test('una sesión de KAGE ofrece ideas portátiles y el descanso manual prevalece', async () => {
  const db = await createInitializedDb();
  try {
    await commitLink(db, {
      plan: ['atBox', 'libre', 'casaB', 'libre', 'casaC', 'atPies', 'libre'],
      days: { [day]: { activity: 'boxing', seconds: 1800, sessions: 1, rounds: 4, sets: 2, rope: 90, partial: 0 } },
    }, false);
    const before = await dailyAssistant(db, day, 'snack');
    expect(before.info).toMatchObject({ actual: 'boxing', source: 'KAGE', training: true });
    expect(before.options[0]?.portable).toBe(true);
    await writeCheckIn(db, { ...newEntry(day), activity: 'rest' }, false, day);
    const after = await dailyAssistant(db, day, 'snack');
    expect(after.info).toMatchObject({ source: 'Manual', training: false });
    expect(after.options.some(o => o.portable)).toBe(false);
    await expect(planIdea(db, before, before.options[0]!.index, day)).rejects.toThrow();
  } finally { await db.delete(); }
});

test('prioriza una receta completa y guardarla dos veces solo crea una casilla', async () => {
  const db = await createInitializedDb();
  try {
    for (const { food, amount } of await loadParts(db, ['arroz', 'atun', 'aguacate'])) {
      await saveLot(db, food.id, Number(amount), day);
    }
    const preview = await dailyAssistant(db, day, 'lunch');
    const idea = preview.options[0]!;
    expect(idea.meal.name).toBe('Arroz con atún y aguacate');
    expect(idea.coverage).toBe(2);
    expect(idea.reasons.join()).toContain('vence');
    const results = await Promise.allSettled([planIdea(db, preview, idea.index, day), planIdea(db, preview, idea.index, day)]);
    expect(results.filter(r => r.status === 'fulfilled')).toHaveLength(1);
    expect(await db.daily_meals.count()).toBe(0);
    expect(await db.pantry_lots.count()).toBe(3);
    expect((await loadWeek(db, day)).week.meals[slot(day, 'lunch')]).toMatchObject({ automatic: false, name: idea.meal.name });
    expect((await dailyAssistant(db, day, 'lunch')).options).toHaveLength(0);
  } finally { await db.delete(); }
});

test('historial por días sin duplicar ingredientes, sin registrar encima de otra comida', async () => {
  const db = await createInitializedDb();
  try {
    const rice = (await loadParts(db, ['arroz']))[0]!.food;
    for (const date of ['2026-12-20', '2026-12-27', '2026-12-27', next]) {
      await addMeal(db, { date, mealType: 'lunch', foodId: rice.id, foodName: rice.name,
        grams: 90, entryMethod: 'search', kcal: 100, proteinG: 4, carbsG: 12, fatG: 4 });
    }
    const preview = await dailyAssistant(db, day, 'lunch');
    expect(preview.previous).toBe(1);
    expect(preview.options[0]?.reasons.join()).toContain('1 día');
    expect((await dailyAssistant(db, next, 'lunch')).recorded).toBe(true);
    await expect(planIdea(db, preview, preview.options[0]!.index, next)).rejects.toThrow();
    await saveLot(db, rice.id, 200, null);
    await expect(planIdea(db, preview, preview.options[0]!.index, day)).rejects.toThrow();
    expect(await db.meal_weeks.count()).toBe(0);
  } finally { await db.delete(); }
});
