import { addDays, isValidISODate } from '../core/dateUtils';
import type { Db } from '../db/db';
import { validateWaterRow } from '../db/validation';

export async function logWater(db: Db, date: string, ml: number) {
  const row = { logged_on: date, ml, created_at: new Date().toISOString() };
  validateWaterRow(row);
  return db.hydration.add(row);
}

export async function waterStats(db: Db, today: string, days: 7 | 30) {
  if (!isValidISODate(today)) throw new Error('Fecha inválida');
  const rows = await db.hydration.where('logged_on').between(addDays(today, 1 - days), today, true, true).toArray();
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.logged_on, (totals.get(row.logged_on) ?? 0) + row.ml);
  const series = Array.from({ length: days }, (_, i) => {
    const date = addDays(today, i + 1 - days);
    return { date, ml: totals.get(date) ?? 0 };
  });
  return {
    series,
    todayMl: totals.get(today) ?? 0,
    todayLogs: rows.filter(row => row.logged_on === today).reverse(),
    loggedDays: totals.size,
    average: totals.size ? Math.round(rows.reduce((sum, r) => sum + r.ml, 0) / totals.size) : 0,
  };
}
