import type { Db } from './db';

/** Se llama dentro de la misma transacción que elimina las comidas. */
export async function restoreStock(db: Db, mealIds: number[]) {
  const moves = await db.pantry_moves.where('meal_id').anyOf(mealIds).toArray();
  for (const m of moves) {
    const lot = await db.pantry_lots.get(m.lot_id);
    if (lot && lot.food_id === m.food_id && lot.expires === m.expires && lot.grams + m.grams <= 1000000) {
      await db.pantry_lots.update(lot.id, { grams: Math.round((lot.grams + m.grams) * 10) / 10 });
    } else {
      await db.pantry_lots.add({ id: lot ? crypto.randomUUID() : m.lot_id,
        food_id: m.food_id, grams: m.grams, expires: m.expires });
    }
    await db.pantry_moves.delete(m.id);
  }
}
