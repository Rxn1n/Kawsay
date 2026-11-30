import { parseISODate } from '../core/dateUtils';
import type { ISODate } from '../core/types';

const WEEKDAYS = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado'];
const MONTHS = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
];

/** "domingo, 29 de noviembre" (sin depender de Intl en Hermes). */
export function formatLongDate(date: ISODate): string {
  const d = new Date(parseISODate(date));
  return `${WEEKDAYS[d.getUTCDay()]}, ${d.getUTCDate()} de ${MONTHS[d.getUTCMonth()]}`;
}

/** "29 nov" */
export function formatShortDate(date: ISODate): string {
  const d = new Date(parseISODate(date));
  return `${d.getUTCDate()} ${MONTHS[d.getUTCMonth()]!.slice(0, 3)}`;
}

/** Número con coma decimal. */
export function formatNumber(n: number, decimals = 0): string {
  return n.toFixed(decimals).replace('.', ',');
}

export function formatKg(n: number): string {
  return `${formatNumber(n, 1)} kg`;
}
