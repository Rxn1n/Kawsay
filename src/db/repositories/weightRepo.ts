import type { ISODate } from '../../core/types';
import { nowIso, type Db } from '../db';
import { mapWeight, type WeightEntry } from '../models';
import { validateWeightRow } from '../validation';

export const MIN_WEIGHT_KG = 30;
export const MAX_WEIGHT_KG = 350;

/** Registra (o corrige) el pesaje de un día. */
export async function upsertWeight(db: Db, date: ISODate, weightKg: number, note: string | null = null): Promise<void> {
  if (!Number.isFinite(weightKg) || weightKg < MIN_WEIGHT_KG || weightKg > MAX_WEIGHT_KG) {
    throw new RangeError(`El peso debe estar entre ${MIN_WEIGHT_KG} y ${MAX_WEIGHT_KG} kg.`);
  }
  const kg = Math.round(weightKg * 100) / 100;
  const now = nowIso();
  await db.transaction('rw', db.weight_logs, async () => {
    const existing = await db.weight_logs.where('logged_on').equals(date).first();
    if (existing) {
      const row = { ...existing, weight_kg: kg, note, updated_at: now };
      validateWeightRow(row);
      await db.weight_logs.put(row);
    } else {
      const row = { logged_on: date, weight_kg: kg, note, created_at: now, updated_at: now };
      validateWeightRow(row);
      await db.weight_logs.add(row);
    }
  });
}

export async function getLatestWeight(db: Db, onOrBefore?: ISODate): Promise<WeightEntry | null> {
  const row = onOrBefore
    ? await db.weight_logs.where('logged_on').belowOrEqual(onOrBefore).reverse().first()
    : await db.weight_logs.orderBy('logged_on').reverse().first();
  return row ? mapWeight(row) : null;
}

export async function getWeightsBetween(db: Db, from: ISODate, to: ISODate): Promise<WeightEntry[]> {
  const rows = await db.weight_logs.where('logged_on').between(from, to, true, true).toArray();
  return rows.map(mapWeight);
}

export async function getWeightOn(db: Db, date: ISODate): Promise<WeightEntry | null> {
  const row = await db.weight_logs.where('logged_on').equals(date).first();
  return row ? mapWeight(row) : null;
}

export async function deleteWeight(db: Db, id: number): Promise<void> {
  await db.weight_logs.delete(id);
}
