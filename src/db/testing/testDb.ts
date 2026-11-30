import { KawsayDB } from '../db';
import { initDatabase } from '../seed';

let counter = 0;

/** Base de datos aislada por prueba (IndexedDB simulado con fake-indexeddb en Node). */
export function createTestDb(): KawsayDB {
  counter += 1;
  return new KawsayDB(`kawsay-test-${Date.now()}-${counter}`);
}

export async function createInitializedDb(): Promise<KawsayDB> {
  const db = createTestDb();
  await initDatabase(db);
  return db;
}
