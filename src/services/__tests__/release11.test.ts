import { afterEach, describe, expect, it, vi } from 'vitest';

import { resetAllData } from '../../db/backup';
import { insertFood, type NewFood } from '../../db/repositories/foodRepo';
import { reconnect, resilient } from '../../db/resilience';
import { createTestDb } from '../../db/testing/testDb';
import { untilTomorrow, whileVisible } from '../../lib/lifecycle';
import { loadModelManifest } from '../vision/models';

const food: NewFood = {
  source: 'user', seedKey: 'user:primer-intento', name: 'Mi alimento',
  kcal100g: 100, protein100g: 2, carbs100g: 20, fat100g: 1,
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Continuidad de la sesión', () => {
  it('recupera una escritura confirmada justo antes de perder la conexión', async () => {
    const db = createTestDb();
    try {
      let calls = 0;
      const id = await resilient(async () => {
        const saved = await insertFood(db, food);
        if (++calls === 1) throw new Error('Connection to Indexed Database server lost');
        return saved;
      }, { database: db });
      expect(calls).toBe(2);
      expect(await db.food_catalog.count()).toBe(1);
      expect((await db.food_catalog.get(id))?.name).toBe(food.name);
    } finally { await db.delete(); }
  });

  it('distingue las acciones nuevas de reintentos simultáneos', async () => {
    const db = createTestDb();
    try {
      const ids = await Promise.all([insertFood(db, food), insertFood(db, food)]);
      expect(ids[1]).toEqual(ids[0]);
      expect(await insertFood(db, { ...food, seedKey: 'user:otro' })).not.toEqual(ids[0]);
      expect(await db.food_catalog.count()).toBe(2);
    } finally { await db.delete(); }
  });

  it('la misma operación admite reintento con código sin aceptar otra alta con el mismo código', async () => {
    const db = createTestDb();
    try {
      const item = { ...food, barcode: '4006381333931' };
      const id = await insertFood(db, item);
      expect(await insertFood(db, item)).toBe(id);
      await expect(insertFood(db, { ...item, seedKey: 'user:otra' })).rejects.toThrow(/Ya existe/);
    } finally { await db.delete(); }
  });

  it('comparte la reapertura solo dentro de la misma base', async () => {
    const a = createTestDb();
    const b = createTestDb();
    try {
      const first = reconnect(a);
      const second = reconnect(b);
      expect(reconnect(a)).toBe(first);
      expect(second).not.toBe(first);
      await Promise.all([first, second]);
      expect(a.isOpen() && b.isOpen()).toBe(true);
    } finally { await Promise.all([a.delete(), b.delete()]); }
  });

  it('revierte el borrado si falla la reconstrucción del catálogo', async () => {
    const db = createTestDb();
    try {
      const id = await insertFood(db, food);
      const hook = () => { throw new Error('sin almacenamiento'); };
      db.food_catalog.hook('creating', hook);
      await expect(resetAllData(db)).rejects.toThrow('sin almacenamiento');
      expect((await db.food_catalog.get(id))?.name).toBe(food.name);
    } finally { await db.delete(); }
  });

  it('calcula la próxima medianoche en hora local, incluso al cambiar de año', () => {
    expect(untilTomorrow(new Date(2026, 11, 31, 23, 59, 59, 900))).toBe(100);
  });

  it('cierra una sola vez al ocultar, reanuda al volver y elimina los listeners', () => {
    const doc = Object.assign(new EventTarget(), { visibilityState: 'visible' });
    const win = new EventTarget();
    vi.stubGlobal('document', doc);
    vi.stubGlobal('window', win);
    const stop = vi.fn();
    const start = vi.fn(() => stop);
    const unsubscribe = whileVisible(start);
    win.dispatchEvent(new Event('pagehide'));
    doc.dispatchEvent(new Event('visibilitychange'));
    expect(stop).toHaveBeenCalledTimes(1);
    expect(start).toHaveBeenCalledTimes(1);
    doc.visibilityState = 'hidden';
    win.dispatchEvent(new Event('pageshow'));
    expect(start).toHaveBeenCalledTimes(1);
    doc.visibilityState = 'visible';
    doc.dispatchEvent(new Event('visibilitychange'));
    win.dispatchEvent(new Event('pageshow'));
    unsubscribe();
    win.dispatchEvent(new Event('pageshow'));
    expect(start).toHaveBeenCalledTimes(2);
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it('reintenta el manifiesto tras un fallo y comparte la consulta en curso', async () => {
    const request = vi.fn().mockRejectedValueOnce(new Error('offline'))
      .mockResolvedValueOnce(Response.json({ food: null, pose: null, generatedAt: 'ok' }));
    vi.stubGlobal('fetch', request);
    const first = loadModelManifest();
    expect(loadModelManifest()).toBe(first);
    expect(await first).toBeNull();
    expect((await loadModelManifest())?.generatedAt).toBe('ok');
    expect(request).toHaveBeenCalledTimes(2);
  });
});
