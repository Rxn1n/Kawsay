import { addDays, todayLocalISODate } from '../core/dateUtils';
import { allocate, available, type Lot } from '../core/pantry';
import type { Db } from '../db/db';
import type { MealType } from '../db/models';
import { revise, slot, type Week } from '../features/planner/week';
import { catalogIdeas } from './pantry';
import { saveWeek } from './planner';
import { loadCalendar } from './weekView';

/** Simula el consumo pendiente antes de probar cada idea, sin mover existencias. */
export function freeLots(week: Week, lots: Lot[], logged: Set<string>, today: string) {
  const demand = Object.entries(week.meals).flatMap(([key, meal], index) => {
    const date = key.slice(0, 10);
    return date < today || logged.has(key) ? [] : meal.items.map(item => ({ ...item, index, date }));
  });
  const remaining = new Map(lots.map(l => [l.id, Math.round(l.grams * 10)]));
  for (const { lot, grams } of allocate(lots, demand).used) {
    remaining.set(lot.id, remaining.get(lot.id)! - Math.round(grams * 10));
  }
  return lots.map(l => ({ ...l, grams: remaining.get(l.id)! / 10 })).filter(l => l.grams > 0 && available(l, today));
}

const tables = (db: Db) => [db.check_ins, db.hydration, db.daily_meals, db.meal_weeks,
  db.kage_link, db.food_catalog, db.pantry_lots];

async function inspect(db: Db, today: string, type: MealType) {
  const [calendar, catalog, lots, history] = await Promise.all([
    loadCalendar(db, today, today), db.food_catalog.toArray(), db.pantry_lots.toArray(),
    db.daily_meals.where('eaten_on').between(addDays(today, -7), today, true, false).toArray(),
  ]);
  const { days, start, week, revision } = calendar;
  const day = days.find(d => d.date === today)!;
  const key = slot(today, type);
  const planned = week.meals[key];
  const recorded = day.slots.has(type);
  const logged = new Set(days.flatMap(d => [...d.slots].map(t => slot(d.date, t))));
  const free = freeLots(week, lots, logged, today);
  const stock = lots.some(l => l.grams > 0 && available(l, today));
  const reserved = lots.some(l => available(l, today) && l.grams > 0 &&
    l.grams > (free.find(r => r.id === l.id)?.grams ?? 0));
  const names = new Map(catalog.map(f => [f.id, f.name]));
  const favorite = new Set(catalog.filter(f => f.is_favorite).map(f => f.id));
  const past = history.filter(m => m.meal_type === type && m.food_id != null);
  const previous = new Set(past.map(m => m.eaten_on)).size;
  const expiry = addDays(today, 3);
  const candidates = planned || recorded ? [] : catalogIdeas(catalog, type, day.info.training);
  const options = candidates.map((idea, index) => {
    // Una propuesta elegida explícitamente es un plato manual. El calendario no lo sustituye.
    const meal = { name: idea.name, note: idea.note, items: idea.items };
    const { used, missing } = allocate(free, meal.items.map((i, index) => ({ ...i, date: today, index })));
    const ids = new Set(meal.items.map(i => i.foodId));
    const repeated = new Set(past.filter(m => ids.has(m.food_id!)).map(m => m.eaten_on)).size;
    const liked = meal.items.find(i => favorite.has(i.foodId));
    const soon = used.filter(u => u.lot.expires && u.lot.expires <= expiry)
      .sort((a, b) => a.lot.expires!.localeCompare(b.lot.expires!))[0];
    const portable = !!idea.automatic && type === 'snack' && day.info.training;
    const coverage = used.length ? missing.length ? 1 : 2 : 0;
    const reasons = [
      portable && 'Opción para llevar al entrenamiento',
      soon && names.get(soon.lot.food_id) + ' vence el ' + soon.lot.expires,
      liked && 'Incluye un favorito · ' + names.get(liked.foodId),
      repeated && 'Ingredientes en tus registros de ' + repeated + (repeated === 1 ? ' día anterior' : ' días anteriores'),
    ].filter((r): r is string => typeof r === 'string');
    const score = Number(portable) * 10 + Number(!!soon) * 8 + Number(!!liked) * 4 + repeated;
    return { meal, index, portable, reasons, coverage, missing, score };
  }).sort((a, b) => b.coverage - a.coverage ||
    (a.coverage === 1 ? a.missing.length - b.missing.length : 0) ||
    b.score - a.score || a.index - b.index);
  return { today, type, start, key, revision, week, options, names, info: day.info,
    planned, recorded, previous, stock, reserved, linked: calendar.linked,
    water: day.water, checkIn: !!day.entry, issue: calendar.issue };
}

export function dailyAssistant(db: Db, today: string, type: MealType) {
  return db.transaction('r', tables(db), () => inspect(db, today, type));
}

type Preview = Awaited<ReturnType<typeof dailyAssistant>>;
export async function planIdea(db: Db, preview: Preview, index: number, today = todayLocalISODate()) {
  const selected = preview.options.find(i => i.index === index);
  if (!selected || preview.today !== today) throw new Error('Vuelve a consultar las ideas de hoy.');
  await db.transaction('rw', tables(db), async () => {
    const fresh = await inspect(db, today, preview.type);
    const option = fresh.options.find(i => i.index === index);
    if (fresh.planned || fresh.recorded || fresh.revision !== preview.revision ||
        JSON.stringify(option) !== JSON.stringify(selected) ||
        JSON.stringify(fresh.info) !== JSON.stringify(preview.info)) {
      throw new Error('Los datos cambiaron. Revisa la propuesta antes de añadirla.');
    }
    const meals = { ...fresh.week.meals, [fresh.key]: selected.meal };
    await saveWeek(db, fresh.start, revise(fresh.week, meals), fresh.revision);
  });
}
