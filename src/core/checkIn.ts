import { isValidISODate } from './dateUtils';

export const activities = {
  boxing: 'Boxeo', strength: 'Fuerza', rope: 'Cuerda',
  mixed: 'Sesión mixta', other: 'Otro entrenamiento', rest: 'Descanso',
} as const;
export type Activity = keyof typeof activities;

export interface CheckIn {
  id: string;
  sleep_min: number | null;
  energy: number | null;
  recovery: number | null;
  activity: Activity | null;
  duration_min: number | null;
  notes: string;
  revision: number;
}

export const newEntry = (date: string): CheckIn => ({
  id: date, sleep_min: null, energy: null, recovery: null, activity: null,
  duration_min: null, notes: '', revision: 0,
});

const integer = (v: unknown, min: number, max: number) =>
  typeof v === 'number' && Number.isSafeInteger(v) && v >= min && v <= max;

export function validateCheckIn(r: Partial<Record<keyof CheckIn, unknown>>) {
  if (typeof r.id !== 'string' || !isValidISODate(r.id)) throw new Error('Fecha de registro inválida.');
  if (!integer(r.revision, 1, Number.MAX_SAFE_INTEGER)) throw new Error('Versión de registro inválida.');
  if (r.sleep_min !== null && !integer(r.sleep_min, 0, 1440)) throw new Error('Revisa el tiempo de sueño.');
  if ([r.energy, r.recovery].some(v => v !== null && !integer(v, 1, 5))) {
    throw new Error('Elige un nivel del 1 al 5.');
  }
  if (r.activity !== null && (typeof r.activity !== 'string' || !Object.hasOwn(activities, r.activity))) {
    throw new Error('Actividad desconocida.');
  }
  if (r.duration_min !== null && (!r.activity || r.activity === 'rest' || !integer(r.duration_min, 1, 1440))) {
    throw new Error('Indica los minutos de entrenamiento o deja el campo vacío.');
  }
  if (typeof r.notes !== 'string' || r.notes.length > 400) throw new Error('La nota admite hasta 400 caracteres.');
  if ([r.sleep_min, r.energy, r.recovery, r.activity].every(v => v === null) && !r.notes.trim()) {
    throw new Error('Completa al menos un campo para guardar el día.');
  }
}

export function sleepMinutes(hours: string, minutes: string): number | null {
  if (!hours && !minutes) return null;
  if (![hours, minutes].every(s => /^\d{0,2}$/.test(s)) || Number(minutes) >= 60) {
    throw new Error('Escribe las horas y los minutos de 0 a 59 por separado.');
  }
  const total = Number(hours) * 60 + Number(minutes);
  if (total > 1440) throw new Error('El sueño no puede superar las 24 horas.');
  return total;
}

export function timeLabel(value: number) {
  const min = Math.round(value);
  const h = Math.floor(min / 60);
  return h === 0 ? min + ' min' : h + ' h' + (min % 60 ? ' ' + (min % 60) + ' min' : '');
}
