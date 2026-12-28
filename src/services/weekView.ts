import { activities } from '../core/checkIn';
import { addDays, todayLocalISODate } from '../core/dateUtils';
import { planNames, scheduledFocus, type Snapshot } from '../core/kage';
import { weekShortages } from '../core/pantry';
import type { Db } from '../db/db';
import { mapFood, type MealType } from '../db/models';
import { fillWeek, toggleTraining } from '../features/planner/ideas';
import { emptyWeek, monday, readWeek, slot, type Week } from '../features/planner/week';
import { MEAL_TYPES } from '../lib/nutrition';
import { saveWeek } from './planner';
import { activityOf, average, readTimeline, summarize, trained, type Day } from './progress';

export const wellness = ['sleep', 'water', 'energy', 'recovery', 'meals'] as const;

export function compareActivity(days: Day[]) {
  const active = days.filter(trained);
  const rest = days.filter(d => activityOf(d) === 'rest');
  return {
    active: active.length, rest: rest.length, unknown: days.length - active.length - rest.length,
    rows: wellness.map(metric => ({ metric, active: average(active, metric), rest: average(rest, metric) })),
  };
}

/** El plan semanal de KAGE es una plantilla actual. Nunca lo proyectamos sobre fechas pasadas. */
export function describeDay(day: Day, snapshot: Snapshot | null, today: string) {
  const actual = day.date <= today ? activityOf(day) : null;
  const focus = snapshot && day.date >= today ? scheduledFocus(snapshot, day.date) : null;
  const plan = focus ? planNames[focus] : day.planned ? 'Entrenamiento' : null;
  const training = actual ? actual !== 'rest' : focus ? focus !== 'libre' : day.planned;
  return {
    actual, plan, training,
    title: actual ? activities[actual] : plan ?? 'Sin registro',
    source: actual ? day.entry?.activity ? 'Manual' : 'KAGE' : focus ? 'Plan de KAGE' : day.planned ? 'Menú' : '',
  };
}

export function mealState(day: Day, type: MealType, week: Week, fromMenu: Set<string>) {
  const key = slot(day.date, type);
  const planned = week.meals[key];
  const recorded = day.slots.has(type);
  return { name: planned?.name, recorded, fromMenu: fromMenu.has(key) };
}

export async function loadCalendar(db: Db, date: string, today = todayLocalISODate()) {
  const start = monday(date);
  const end = addDays(start, 6);
  const timeline = await readTimeline(db, end, 7);
  const { series, snapshot, weeks, fromMenu } = timeline;
  const row = weeks.find(w => w.id === start);
  const week = row ? readWeek(row) : emptyWeek();
  const elapsed = series.filter(d => d.date <= today);
  const summary = elapsed.length ? summarize(elapsed) : null;
  const days = series.map(day => ({
    ...day, info: describeDay(day, snapshot, today),
    meals: MEAL_TYPES.map(type => ({ type, items: timeline.items.get(slot(day.date, type)) ?? [], ...mealState(day, type, week, fromMenu) })),
  }));
  return {
    start, end, today, days, week, revision: row?.plan_json, linked: !!snapshot, issue: timeline.issue,
    summary, comparison: compareActivity(elapsed),
    menuCount: Object.keys(week.meals).length,
    loggedMenu: days.filter(d => d.date <= today).flatMap(d => d.meals).filter(m => m.fromMenu).length,
  };
}

export type CalendarData = Awaited<ReturnType<typeof loadCalendar>>;

export async function previewMenu(db: Db, date: string, today = todayLocalISODate()) {
  return db.transaction('r', [db.check_ins, db.hydration, db.daily_meals, db.meal_weeks, db.kage_link,
    db.food_catalog, db.pantry_lots], async () => {
    const data = await loadCalendar(db, date, today);
    const { start, week, days, revision } = data;
    const foods = (await db.food_catalog.toArray()).map(mapFood);
    const names = new Map(foods.map(f => [f.id, f.name]));
    const recorded = new Set(days.flatMap(d => [...d.slots].map(type => slot(d.date, type))));
    let proposal = week;
    for (const d of days) {
      if (d.date < today || d.info.training === week.training.includes(d.date)) continue;
      proposal = toggleTraining(proposal, d.date, foods, recorded.has(slot(d.date, 'snack')));
    }
    proposal = fillWeek(start, proposal, foods, today, recorded);
    const changes = days.filter(d => d.date >= today).map(d => {
      const dishes = MEAL_TYPES.flatMap(type => {
        const key = slot(d.date, type);
        const before = week.meals[key];
        const after = proposal.meals[key];
        if (!after || JSON.stringify(before) === JSON.stringify(after)) return [];
        return [{ type, name: after.name, prior: before?.name }];
      });
      return { date: d.date, activity: d.info.title, source: d.info.source,
        training: d.info.training, changed: d.planned !== d.info.training, dishes };
    }).filter(d => d.changed || d.dishes.length);
    const lots = await db.pantry_lots.toArray();
    const missing = weekShortages(proposal, recorded, lots, today).map(p => ({ ...p, name: names.get(p.foodId) }));
    return { start, today, revision, proposal, changes, missing };
  });
}

export type MenuPreview = Awaited<ReturnType<typeof previewMenu>>;

export async function acceptMenu(db: Db, preview: MenuPreview, today = todayLocalISODate()) {
  return db.transaction('rw', [db.check_ins, db.hydration, db.daily_meals, db.meal_weeks, db.kage_link,
    db.food_catalog, db.pantry_lots], async () => {
    const latest = await previewMenu(db, preview.start, today);
    if (JSON.stringify(latest) !== JSON.stringify(preview)) {
      throw new Error('Cambió la semana, el menú o la despensa. Vuelve a generar la propuesta.');
    }
    if (latest.changes.length) await saveWeek(db, latest.start, latest.proposal, latest.revision);
  });
}
