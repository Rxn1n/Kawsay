import type { Db } from '../db/db';
import { decodeSnapshot, MAX_KAGE_BYTES, parseKage, type LinkRow, type Snapshot } from '../core/kage';

const key = 'shinobi.v1';
const changed = 'Los datos cambiaron. Vuelve a revisar la vista previa.';
export const issues = {
  missing: 'No se encontró KAGE en este navegador. Se mantiene la última copia.',
  invalid: 'No se pudo leer el historial de KAGE. Se mantiene la última copia.',
  review: 'El historial local tiene menos registros. Revisa los cambios antes de reemplazar la copia.',
};

export async function importFile(file: File) {
  if (file.size > MAX_KAGE_BYTES) throw new Error('El archivo supera los 16 MB.');
  return parseKage(await file.text());
}

export function previewLocal() {
  let raw;
  try { raw = localStorage.getItem(key); }
  catch { throw new Error('El navegador bloqueó el almacenamiento compartido. Usa la copia JSON.'); }
  if (!raw) throw new Error('No se encontró KAGE aquí. Abre ambas apps en el mismo navegador o usa la copia JSON.');
  return parseKage(raw, true);
}

export function differences(old: Snapshot | null, next: Snapshot) {
  let added = 0, updated = 0, removed = 0, reduced = false;
  for (const [date, day] of Object.entries(next.days)) {
    const previous = old?.days[date];
    if (!previous) added++;
    else if (JSON.stringify(previous) !== JSON.stringify(day)) {
      updated++;
      if (previous.sessions > day.sessions) reduced = true;
    }
  }
  if (old) for (const date of Object.keys(old.days)) if (!next.days[date]) removed++;
  return { added, updated, removed, reduced, planChanged: !!old && old.plan.join() !== next.plan.join() };
}

function timestamp(last?: LinkRow) { return Math.max(Date.now(), (last?.synced_at ?? 0) + 1); }

export async function commitLink(db: Db, snapshot: Snapshot, automatic: boolean, expected?: number) {
  const json = JSON.stringify(snapshot);
  await db.transaction('rw', db.kage_link, async () => {
    const last = await db.kage_link.get(1);
    if (last?.synced_at !== expected || (automatic && JSON.stringify(previewLocal()) !== json)) throw new Error(changed);
    await db.kage_link.put({ id: 1, synced_at: timestamp(last), snapshot: json, automatic });
  });
}

export async function disconnect(db: Db, expected: number, erase: boolean) {
  await db.transaction('rw', db.kage_link, async () => {
    const row = await db.kage_link.get(1);
    if (!row || row.synced_at !== expected) throw new Error(changed);
    if (erase) await db.kage_link.delete(1);
    else await db.kage_link.put({ ...row, automatic: false, issue: null, synced_at: timestamp(row) });
  });
}

// La lectura del almacenamiento de KAGE requiere una vinculación local confirmada.
// Una restauración JSON nunca reactiva la sincronización por sí sola.
export async function syncLocal(db: Db, read = () => localStorage.getItem(key)) {
  await db.transaction('rw', db.kage_link, async () => {
    const row = await db.kage_link.get(1);
    if (!row?.automatic) return;
    let issue: LinkRow['issue'] = null;
    let json = row.snapshot;
    try {
      const text = read();
      if (!text) issue = 'missing';
      else {
        const next = parseKage(text, true);
        const diff = differences(decodeSnapshot(row.snapshot), next);
        if (diff.removed || diff.reduced) issue = 'review';
        else json = JSON.stringify(next);
      }
    } catch { issue = 'invalid'; }
    if (json !== row.snapshot || (row.issue ?? null) !== issue) {
      await db.kage_link.put({ ...row, synced_at: json === row.snapshot ? row.synced_at : timestamp(row), snapshot: json, issue });
    }
  });
}

export function watchKage(db: Db) {
  let timer: number | undefined;
  const refresh = () => {
    if (document.hidden) return;
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      void syncLocal(db).catch(() => console.warn('No se pudo actualizar el enlace local de KAGE.'));
    }, 350);
  };
  const storage = (e: StorageEvent) => { if (e.key === key || e.key === null) refresh(); };
  window.addEventListener('storage', storage);
  window.addEventListener('pageshow', refresh);
  window.addEventListener('focus', refresh);
  document.addEventListener('visibilitychange', refresh);
  refresh();
  return () => {
    window.clearTimeout(timer);
    window.removeEventListener('storage', storage);
    window.removeEventListener('pageshow', refresh);
    window.removeEventListener('focus', refresh);
    document.removeEventListener('visibilitychange', refresh);
  };
}
