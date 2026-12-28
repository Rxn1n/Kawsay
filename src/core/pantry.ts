import { isValidISODate } from './dateUtils';
import type { Part, Week } from '../features/planner/week';

export interface Lot {
  id: string;
  food_id: number;
  grams: number;
  expires: string | null;
}
export interface Movement extends Lot {
  meal_id: number;
  lot_id: string;
}

const positiveId = (v: unknown) => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const validKey = (v: unknown) => typeof v === 'string' && /^[A-Za-z0-9_-]{1,80}$/.test(v);

export function validateLot(r: Record<string, unknown>) {
  if (!validKey(r.id) || !positiveId(r.food_id) || typeof r.grams !== 'number' ||
    !(r.grams >= 0.1 && r.grams <= 1000000) || Math.round(r.grams * 10) / 10 !== r.grams ||
    (r.expires !== null && (typeof r.expires !== 'string' || !isValidISODate(r.expires)))) {
    throw new Error('Revisa el alimento, la fecha y los gramos del lote. Usa como máximo un decimal.');
  }
}

export function validateMovement(r: Record<string, unknown>) {
  validateLot({ ...r, id: r.lot_id });
  if (!positiveId(r.meal_id) || !validKey(r.lot_id) || r.id !== r.meal_id + '_' + r.lot_id) {
    throw new Error('Descuento de despensa inválido.');
  }
}

export function byExpiry(a: Lot, b: Lot) {
  return (a.expires ?? '9999-99-99').localeCompare(b.expires ?? '9999-99-99') || a.id.localeCompare(b.id);
}

export const available = (l: Lot, date: string) => !l.expires || l.expires >= date;

export interface Demand extends Part { date: string; index: number }

// Décimas de gramo. Una misma existencia nunca se asigna a dos comidas.
export function allocate(lots: Lot[], demand: Demand[]) {
  const stock = new Map<number, Lot[]>();
  for (const lot of [...lots].sort(byExpiry)) {
    const bucket = stock.get(lot.food_id) ?? [];
    bucket.push({ ...lot });
    stock.set(lot.food_id, bucket);
  }
  const used: { lot: Lot; index: number; grams: number }[] = [];
  const missing = new Map<number, number>();
  for (const item of [...demand].sort((a, b) => a.date.localeCompare(b.date))) {
    let left = Math.round(item.grams * 10);
    for (const lot of stock.get(item.foodId) ?? []) {
      if (!left) break;
      if (!lot.grams || !available(lot, item.date)) continue;
      const units = Math.round(lot.grams * 10);
      const take = Math.min(units, left);
      used.push({ lot: { ...lot }, index: item.index, grams: take / 10 });
      lot.grams = (units - take) / 10;
      left -= take;
    }
    if (left > 0) missing.set(item.foodId, (missing.get(item.foodId) ?? 0) + left);
  }
  return { used, missing: Array.from(missing, ([foodId, n]) => ({ foodId, grams: n / 10 })) };
}

export function weekShortages(week: Week, logged: Set<string>, lots: Lot[], today: string) {
  const demand = Object.entries(week.meals).flatMap(([key, meal], index) => {
    const date = key.slice(0, 10);
    return logged.has(key) || date < today ? [] : meal.items.map(item => ({ ...item, date, index }));
  });
  return allocate(lots, demand).missing;
}
