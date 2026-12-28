import { decodeSnapshot, totals, type KageDay } from '../core/kage';
import { activities, validateCheckIn, type CheckIn } from '../core/checkIn';
import { addDays, isValidISODate, todayLocalISODate } from '../core/dateUtils';
import type { Db } from '../db/db';
import type { MealType } from '../db/models';
import { monday, readWeek } from '../features/planner/week';
import { MEAL_TYPES } from '../lib/nutrition';

export async function writeCheckIn(db: Db, draft: CheckIn, remove = false, today = todayLocalISODate()) {
  if (!isValidISODate(draft.id) || draft.id > today) throw new Error('Elige hoy o una fecha anterior.');
  return db.transaction('rw', db.check_ins, async () => {
    const stored = await db.check_ins.get(draft.id);
    if ((stored?.revision ?? 0) !== draft.revision) {
      throw new Error('Este día cambió en otra ventana. Cancela y vuelve a abrirlo para ver los cambios.');
    }
    if (remove) {
      if (!stored) throw new Error('El registro ya no existe.');
      await db.check_ins.delete(draft.id);
      return;
    }
    const next = { ...draft, notes: draft.notes.trim(), revision: Math.max(Date.now(), draft.revision + 1) };
    validateCheckIn(next);
    await db.check_ins.put(next);
  });
}

export type Period = 7 | 30;
export const labels = {
  duration: 'Duración', sleep: 'Sueño', energy: 'Energía', recovery: 'Recuperación', water: 'Agua', meals: 'Comidas',
} as const;
export type Metric = keyof typeof labels;
export const metrics = Object.keys(labels) as Metric[];

export interface Day {
  date: string;
  entry: CheckIn | null;
  kage: KageDay | null;
  planned: boolean;
  slots: Set<MealType>;
  water: number | null;
}

export function metricValue(day: Day, metric: Metric): number | null {
  switch (metric) {
    case 'duration': return minutesOf(day);
    case 'sleep': return day.entry?.sleep_min ?? null;
    case 'energy': return day.entry?.energy ?? null;
    case 'recovery': return day.entry?.recovery ?? null;
    case 'water': return day.water;
    case 'meals': return day.slots.size || null;
  }
}

export function average(days: Day[], metric: Metric) {
  const values = days.map(d => metricValue(d, metric)).filter((v): v is number => v !== null);
  return { count: values.length, value: values.length ? values.reduce((sum, v) => sum + v, 0) / values.length : null };
}

// La actividad manual tiene prioridad. Anotar solo el sueño o la energía no oculta KAGE.
export const activityOf = (d: Day) => d.entry?.activity ?? d.kage?.activity ?? null;
export const minutesOf = (d: Day) => d.entry?.activity ? d.entry.duration_min :
  d.kage?.seconds ? d.kage.seconds / 60 : null;
export const trained = (d: Day) => !!activityOf(d) && activityOf(d) !== 'rest';

export function summarize(days: Day[]) {
  const training = days.filter(trained);
  const rest = days.filter(d => activityOf(d) === 'rest');
  const kageDays = days.filter(d => d.kage?.sessions);
  const kage = totals(kageDays.map(d => d.kage!));
  const timed = training.filter(d => minutesOf(d) != null);
  const byActivity = Object.entries(activities).map(([key, label]) => ({
    label, count: training.filter(d => activityOf(d) === key).length,
  })).filter(a => a.count);
  const mealDays = MEAL_TYPES.map(type => ({ type, count: days.filter(d => d.slots.has(type)).length }));
  return {
    days, start: days[0]!.date, end: days[days.length - 1]!.date, mealDays, byActivity,
    kage: { ...kage, days: kageDays.length, recovery: average(kageDays, 'recovery'),
      sleep: average(kageDays, 'sleep'), water: average(kageDays, 'water'), energy: average(kageDays, 'energy') },
    totalMeals: days.reduce((n, d) => n + d.slots.size, 0),
    planned: days.filter(d => d.planned).length,
    plannedAndTrained: training.filter(d => d.planned).length,
    training: training.length, rest: rest.length, timed: timed.length,
    minutes: timed.reduce((n, d) => n + minutesOf(d)!, 0),
    energyTraining: average(training, 'energy'), energyRest: average(rest, 'energy'),
    stats: Object.fromEntries(metrics.map(m => [m, average(days, m)])) as Record<Metric, ReturnType<typeof average>>,
  };
}

export type Summary = ReturnType<typeof summarize>;

/** Lectura compartida entre el calendario semanal y el informe de progreso. */
export async function readTimeline(db: Db, end: string, count: number) {
  const start = addDays(end, 1 - count);
  const days = new Map<string, Day>();
  for (let i = 0; i < count; i++) {
    const date = addDays(start, i);
    days.set(date, { date, entry: null, kage: null, planned: false, slots: new Set(), water: null });
  }
  return db.transaction('r', [db.check_ins, db.hydration, db.daily_meals, db.meal_weeks, db.kage_link], async () => {
    const [checks, water, meals, weeks, link] = await Promise.all([
      db.check_ins.where('id').between(start, end, true, true).toArray(),
      db.hydration.where('logged_on').between(start, end, true, true).toArray(),
      db.daily_meals.where('eaten_on').between(start, end, true, true).toArray(),
      db.meal_weeks.where('id').between(monday(start), monday(end), true, true).toArray(),
      db.kage_link.get(1),
    ]);
    const snapshot = link ? decodeSnapshot(link.snapshot) : null;
    if (snapshot) {
      for (const day of days.values()) day.kage = snapshot.days[day.date] ?? null;
    }
    for (const row of checks) days.get(row.id)!.entry = row;
    for (const row of water) {
      const day = days.get(row.logged_on)!;
      day.water = (day.water ?? 0) + row.ml;
    }
    const fromMenu = new Set<string>();
    const items = new Map<string, string[]>();
    for (const m of meals) {
      days.get(m.eaten_on)!.slots.add(m.meal_type);
      const key = m.eaten_on + ':' + m.meal_type;
      const names = items.get(key) ?? [];
      names.push(m.food_name);
      items.set(key, names);
      if (m.request_id?.startsWith('plate:menu:' + key + ':')) fromMenu.add(key);
    }
    for (const row of weeks) {
      for (const date of readWeek(row).training) {
        const day = days.get(date);
        if (day) day.planned = true;
      }
    }
    return { series: [...days.values()], weeks, snapshot, fromMenu, items, issue: link?.issue };
  });
}

export async function loadProgress(db: Db, end: string, length: Period) {
  const { series } = await readTimeline(db, end, length * 2);
  return { current: summarize(series.slice(length)), previous: summarize(series.slice(0, length)) };
}

export type ProgressData = Awaited<ReturnType<typeof loadProgress>>;
