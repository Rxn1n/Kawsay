import type { Db } from '../db/db';
import { mapFood } from '../db/models';

/** Solo votos registrados en el diario. Las zonas no influyen en las fotos completas. */
export async function photoPreference(db: Db, hint: string | undefined, area = false) {
  if (!hint) return null;
  const key = area ? 'area:' + hint : hint;
  const recent = await db.daily_meals.orderBy('id').reverse().limit(150).toArray();
  const votes = new Map<number, number>();
  for (const row of recent) {
    if (row.photo_hint !== key || !row.food_id || row.entry_method !== 'photo') continue;
    votes.set(row.food_id, (votes.get(row.food_id) ?? 0) + 1);
  }
  const total = [...votes.values()].reduce((sum, n) => sum + n, 0);
  // En caso de empate se conserva el orden de la selección más reciente.
  for (const [id, count] of [...votes].sort((a, b) => b[1] - a[1])) {
    const row = await db.food_catalog.get(id);
    if (row) return { key, food: mapFood(row), count, total, preferred: count >= 2 && count > total / 2 };
  }
  return null;
}

/** Quita las asociaciones de esta sugerencia, sin tocar entradas, porciones ni otros contextos. */
export async function forgetPreference(db: Db, key: string) {
  if (!key) return 0;
  return db.daily_meals.filter(row => row.entry_method === 'photo' && row.photo_hint === key)
    .modify({ photo_hint: null });
}

/** Referencia descriptiva, nunca cambia la porción automáticamente. */
export async function portionHistory(db: Db, id: number) {
  if (!Number.isSafeInteger(id) || id <= 0) return null;
  const recent = await db.daily_meals.where('food_id').equals(id).reverse().limit(20).toArray();
  const amounts = recent.flatMap(r => r.grams && r.grams >= 1 && r.grams <= 5000 ? [r.grams] : [])
    .slice(0, 7).sort((a, b) => a - b);
  const count = amounts.length;
  if (count < 3) return null;
  const middle = Math.floor(count / 2);
  const median = (amounts[middle]! + amounts[Math.floor((count - 1) / 2)]!) / 2;
  return { id, count, grams: Math.round(median * 10) / 10 };
}
