import { isValidISODate, parseISODate } from './dateUtils';
import type { Activity } from './checkIn';

export const planNames = {
  casaA: 'Fuerza y postura', casaB: 'Piernas y equilibrio', casaC: 'Fuerza y coordinación',
  movilidad: 'Movilidad', libre: 'Descanso', general: 'Cuerpo completo', piernas: 'Piernas', core: 'Tronco',
  atBase: 'Fuerza y control', atBox: 'Boxeo y reacción', atPies: 'Rapidez e impulso', atFondo: 'Base aeróbica',
};
type Focus = keyof typeof planNames;
const base: Focus[] = ['casaA', 'movilidad', 'casaB', 'libre', 'casaC', 'atPies', 'libre'];

export interface KageDay {
  activity: Activity;
  sessions: number;
  seconds: number;
  sets: number;
  rounds: number;
  rope: number;
  partial: number;
}
export interface Snapshot { days: Record<string, KageDay>; plan: Focus[] }
export interface LinkRow {
  id: 1;
  snapshot: string;
  synced_at: number;
  // El permiso solo vale en este navegador y nunca se restaura desde un archivo.
  automatic?: boolean;
  issue?: 'missing' | 'invalid' | 'review' | null;
}

export const MAX_KAGE_BYTES = 16 * 1024 * 1024;
const invalid = (): never => { throw new Error('Copia de RXN–KAGE inválida. Elige el JSON exportado por KAGE 3.0.'); };
const obj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
const validDate = (x: unknown): x is string => typeof x === 'string' && isValidISODate(x) && x >= '1900-01-01';
const number = (v: unknown, max = 86400): number =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= max ? v : invalid();
const count = (v: unknown): number => Number.isSafeInteger(v) ? number(v, 1000000) : invalid();
const planOf = (v: unknown): Focus[] => Array.isArray(v) && v.length === 7 &&
  v.every(k => typeof k === 'string' && Object.hasOwn(planNames, k)) ? v : invalid();
const dateOf = (v: unknown): string => validDate(v) ? v : invalid();
const objects = (v: unknown): Record<string, unknown>[] => Array.isArray(v) && v.every(obj) ? v : invalid();
const blank = (): KageDay => ({ activity: 'rest', sessions: 0, seconds: 0, sets: 0, rounds: 0, rope: 0, partial: 0 });

export function scheduledFocus(snapshot: Snapshot, date: string): Focus {
  if (snapshot.days[date]?.activity === 'rest') return 'libre';
  return snapshot.plan[(new Date(parseISODate(date)).getUTCDay() + 6) % 7]!;
}

function combine(a: Activity, b: Activity): Activity {
  return a === 'rest' || a === b ? b : 'mixed';
}

function extraActivity(x: Record<string, unknown>, rope: number): Activity {
  if (['dojo', 'combate', 'desahogo'].includes(String(x.tipo)) || x.foco === 'atBox' || x.rutinaId === 'cierre-boxeo') return 'boxing';
  if (x.rutinaId === 'cierre-mixto') return rope > 0 ? 'mixed' : 'other';
  if (rope > 0) return 'rope';
  if (['atBase', 'piernas', 'core', 'general'].includes(String(x.foco))) return 'strength';
  return 'other';
}

// La copia se reduce a totales diarios. Nunca se persisten los objetos originales.
export function parseKage(text: string, local = false): Snapshot {
  if (!text || text.length > MAX_KAGE_BYTES) return invalid();
  let root: unknown;
  try { root = JSON.parse(text.replace(/^\uFEFF/, '')); } catch { return invalid(); }
  if (!obj(root) || (!local && root.app !== 'rxn-kage')) return invalid();
  const raw = local ? root : root.datos;
  if (!obj(raw) || raw.v !== 1 || !obj(raw.kage) || !Array.isArray(raw.kage.descansos)) return invalid();
  const plan = planOf(raw.kage.plan ?? base);
  const days: Snapshot['days'] = {};
  for (const date of raw.kage.descansos) days[dateOf(date)] = blank();
  const missions = new Map<string, { date: string; day: KageDay }>();
  const seen = new Set<string>();
  function unique(x: Record<string, unknown>, key: string, timestamp: unknown) {
    const id = x.id ?? (typeof timestamp === 'number' && timestamp > 0 ? 'legacy-' + timestamp : null);
    if ((typeof id !== 'string' && !Number.isSafeInteger(id)) || !String(id).trim()) return invalid();
    const k = key + String(id);
    if (seen.has(k)) return invalid();
    seen.add(k);
    return String(id);
  }
  function add(date: string, activity: Activity, seconds: number) {
    const d = days[date] ??= blank();
    d.activity = combine(d.activity, activity);
    d.sessions++;
    d.seconds += seconds;
    return d;
  }

  for (const s of objects(raw.sesiones)) {
    const date = dateOf(s.fecha);
    const id = unique(s, 's:', s.inicio);
    if (!obj(s.saco) || !Number.isSafeInteger(s.inicio) || !Number.isSafeInteger(s.fin)) return invalid();
    const elapsed = number(s.fin, Number.MAX_SAFE_INTEGER) - number(s.inicio, Number.MAX_SAFE_INTEGER);
    if (elapsed < 0) return invalid();
    let sets = 0;
    for (const e of objects(s.fuerza)) {
      for (const part of objects(e.series)) if (part.hecha === true && number(part.valor ?? 0, 1000000) > 0) sets++;
    }
    const rounds = count(s.saco.asaltosHechos ?? 0);
    const boxing = rounds || number(s.saco.desahogoS ?? 0);
    const strength = sets || (obj(s.abs) && count(s.abs.rondasHechas ?? 0)) || (obj(s.emom) && s.emom.hecho === true);
    if (!boxing && !strength) continue;
    const day = add(date, boxing ? (strength ? 'mixed' : 'boxing') : 'strength', Math.round(elapsed / 1000));
    day.sets += sets;
    day.rounds += rounds;
    missions.set(id, { date, day });
  }
  for (const x of objects(raw.extras)) {
    const date = dateOf(x.fecha);
    unique(x, 'x:', x.ts);
    const seconds = Math.round(number(x.segundos));
    if (!seconds) continue;
    const rope = Math.round(number(x.cuerdaS ?? 0, seconds));
    const activity = extraActivity(x, rope);
    // Como en Informes de KAGE, el tiempo del cierre ya está en la misión.
    const parent = x.sesionId != null ? missions.get(String(x.sesionId)) : undefined;
    const day = parent?.day ?? add(date, activity, seconds);
    if (parent) day.activity = combine(day.activity, activity);
    day.rounds += count(x.asaltos ?? 0);
    day.rope += rope;
    if (x.completo === false) day.partial++;
  }
  return checkSnapshot({ days, plan });
}

function checkSnapshot(x: unknown): Snapshot {
  if (!obj(x) || !obj(x.days)) return invalid();
  const days: Snapshot['days'] = {};
  for (const [date, d] of Object.entries(x.days).sort(([a], [b]) => a.localeCompare(b))) {
    if (!validDate(date) || !obj(d) || typeof d.activity !== 'string' ||
        !['boxing', 'strength', 'rope', 'mixed', 'other', 'rest'].includes(d.activity)) return invalid();
    const activity = d.activity as Activity;
    const sessions = count(d.sessions);
    const seconds = count(d.seconds);
    const sets = count(d.sets);
    const rounds = count(d.rounds);
    const rope = count(d.rope);
    const partial = count(d.partial);
    if ((activity === 'rest') !== (sessions === 0) || (!sessions && (seconds || sets || rounds || rope || partial))) return invalid();
    days[date] = { activity, sessions, seconds, sets, rounds, rope, partial };
  }
  return { days, plan: planOf(x.plan) };
}

export function decodeSnapshot(text: unknown): Snapshot {
  if (typeof text !== 'string' || text.length > MAX_KAGE_BYTES) return invalid();
  return checkSnapshot(JSON.parse(text));
}

export function validateLink(row: Record<string, unknown>) {
  if (row.id !== 1 || !Number.isSafeInteger(row.synced_at) || number(row.synced_at, 8640000000000000) === 0) return invalid();
  row.snapshot = JSON.stringify(decodeSnapshot(row.snapshot));
}

export function totals(days: KageDay[]) {
  const total = blank();
  for (const d of days) {
    for (const k of ['sessions', 'seconds', 'rounds', 'sets', 'rope', 'partial'] as const) total[k] += d[k];
  }
  const { activity: _ignored, ...result } = total;
  return result;
}
