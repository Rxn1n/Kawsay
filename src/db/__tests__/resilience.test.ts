import { addMeal, getMealsForDate } from '../repositories';
import { describeError, isConnectionLost, resilient } from '../resilience';
import { createInitializedDb } from '../testing/testDb';

const lost = () => Object.assign(new Error('Connection to Indexed Database server lost. Refresh the page to try again'), { name: 'UnknownError' });

describe('resiliencia de IndexedDB (Safari en iPhone)', () => {
  test('reconoce los errores de conexión perdida, también envueltos por Dexie', () => {
    expect(isConnectionLost(lost())).toBe(true);
    expect(isConnectionLost({ name: 'DatabaseClosedError', message: 'x' })).toBe(true);
    expect(isConnectionLost({ name: 'AbortError', message: 'x', inner: lost() })).toBe(true);
    expect(isConnectionLost(new RangeError('La cantidad debe ser mayor que 0 g.'))).toBe(false);
  });

  test('reabre la base y reintenta una vez cuando la conexión se perdió', async () => {
    const db = await createInitializedDb();
    let calls = 0;
    const id = await resilient(
      async () => {
        calls += 1;
        if (calls === 1) throw lost();
        return addMeal(db, {
          date: '2026-12-02', mealType: 'lunch', foodId: null, foodName: 'Prueba', grams: null,
          kcal: 300, proteinG: 20, carbsG: 30, fatG: 10, entryMethod: 'quick_add',
        });
      },
      { database: db },
    );
    expect(calls).toBe(2);
    expect(id).toBeGreaterThan(0);
    expect(await getMealsForDate(db, '2026-12-02')).toHaveLength(1);
  });

  test('no reintenta errores de validación y los muestra tal cual', async () => {
    const db = await createInitializedDb();
    let calls = 0;
    const p = resilient(async () => {
      calls += 1;
      throw new RangeError('La cantidad debe ser mayor que 0 g.');
    }, { database: db });
    await expect(p).rejects.toThrow(RangeError);
    expect(calls).toBe(1);
    expect(describeError(new RangeError('abc'))).toBe('abc');
    expect(describeError(lost())).toContain('(UnknownError)');
  });

  test('reintenta si la operación se queda colgada', async () => {
    const db = await createInitializedDb();
    let calls = 0;
    const result = await resilient(
      () => {
        calls += 1;
        return calls === 1 ? new Promise<number>(() => undefined) : Promise.resolve(7);
      },
      { database: db, timeoutMs: 50 },
    );
    expect(result).toBe(7);
  });
});
