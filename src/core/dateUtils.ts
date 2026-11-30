import type { ISODate } from './types';

/**
 * Utilidades de fecha basadas en UTC para que los cálculos semanales no se
 * desplacen un día por cambios de zona horaria u horario de verano.
 */

const ISO_DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;
const MS_PER_DAY = 86_400_000;

export function isValidISODate(value: string): boolean {
  const m = ISO_DATE_RE.exec(value);
  if (!m) return false;
  const [, y, mo, d] = m;
  const date = new Date(Date.UTC(Number(y), Number(mo) - 1, Number(d)));
  return (
    date.getUTCFullYear() === Number(y) &&
    date.getUTCMonth() === Number(mo) - 1 &&
    date.getUTCDate() === Number(d)
  );
}

export function parseISODate(value: ISODate): number {
  if (!isValidISODate(value)) {
    throw new RangeError(`Fecha inválida (se espera YYYY-MM-DD): "${value}"`);
  }
  const [y, mo, d] = value.split('-').map(Number) as [number, number, number];
  return Date.UTC(y, mo - 1, d);
}

export function formatISODate(epochMs: number): ISODate {
  const d = new Date(epochMs);
  const y = d.getUTCFullYear();
  const mo = String(d.getUTCMonth() + 1).padStart(2, '0');
  const day = String(d.getUTCDate()).padStart(2, '0');
  return `${y}-${mo}-${day}`;
}

export function addDays(date: ISODate, days: number): ISODate {
  return formatISODate(parseISODate(date) + days * MS_PER_DAY);
}

/** Días enteros de `from` a `to` (positivo si `to` es posterior). */
export function diffInDays(from: ISODate, to: ISODate): number {
  return Math.round((parseISODate(to) - parseISODate(from)) / MS_PER_DAY);
}

/** Fecha local del dispositivo como YYYY-MM-DD (para registrar "hoy"). */
export function todayLocalISODate(now: Date = new Date()): ISODate {
  const y = now.getFullYear();
  const mo = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${mo}-${d}`;
}

/**
 * Fecha de nacimiento aproximada para una edad dada (mismo día y mes que
 * `onDate`). Se usa cuando el onboarding solo pregunta la edad. Si `onDate` es
 * 29 de febrero y el año resultante no es bisiesto, usa el 28.
 */
export function birthDateFromAge(age: number, onDate: ISODate): ISODate {
  if (!Number.isInteger(age) || age < 0 || age > 130) {
    throw new RangeError(`Edad inválida: ${age}`);
  }
  parseISODate(onDate);
  const [y, m, d] = onDate.split('-') as [string, string, string];
  const candidate = `${String(Number(y) - age).padStart(4, '0')}-${m}-${d}`;
  return isValidISODate(candidate) ? candidate : `${String(Number(y) - age).padStart(4, '0')}-${m}-28`;
}

/** Edad cumplida en años a partir de la fecha de nacimiento. */
export function ageFromBirthDate(birthDate: ISODate, onDate: ISODate): number {
  const [by, bm, bd] = birthDate.split('-').map(Number) as [number, number, number];
  const [y, m, d] = onDate.split('-').map(Number) as [number, number, number];
  parseISODate(birthDate);
  parseISODate(onDate);
  let age = y - by;
  if (m < bm || (m === bm && d < bd)) age -= 1;
  return age;
}
