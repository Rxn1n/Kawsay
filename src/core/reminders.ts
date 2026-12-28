import { addDays, todayLocalISODate } from './dateUtils';
import type { MealType } from '../db/models';
import { MEAL_TYPE_LABELS } from '../lib/nutrition';

export const defaults = {
  breakfast: '07:00', water1: '10:00', lunch: '13:00', water2: '15:00',
  snack: '16:30', dinner: '19:00', water3: '20:00',
};
export type ReminderId = keyof typeof defaults;
export const reminderIds = Object.keys(defaults) as ReminderId[];
export const mealFor = (id: ReminderId) => id.startsWith('water') ? null : id as MealType;
export function reminderLabel(id: ReminderId) {
  const meal = mealFor(id);
  return meal ? MEAL_TYPE_LABELS[meal] : 'Agua ' + id.slice(-1);
}

export interface Reminder { time: string; enabled: boolean }
export type Schedule = Record<ReminderId, Reminder>;
export type Dismissals = Partial<Record<ReminderId, { date: string; time: string; until: number }>>;
export interface ReminderState { schedule: Schedule; dismissed: Dismissals }

const isTime = (value: unknown): value is string =>
  typeof value === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(value);
export function readReminders(raw: string | null): ReminderState {
  let data;
  try { data = JSON.parse(raw || '{}'); } catch { data = null; }
  const schedule = {} as Schedule;
  const dismissed: Dismissals = {};
  for (const id of reminderIds) {
    const r = data?.schedule?.[id];
    schedule[id] = isTime(r?.time) ? { time: r.time, enabled: r.enabled === true } :
      { time: defaults[id], enabled: false };
    const d = data?.dismissed?.[id];
    if (typeof d?.date === 'string' && d.time === schedule[id].time && Number.isSafeInteger(d.until)) {
      dismissed[id] = { date: d.date, time: d.time, until: d.until };
    }
  }
  return { schedule, dismissed };
}

export function enabledIds(schedule: Schedule) {
  return reminderIds.filter(id => schedule[id].enabled).sort((a, b) => schedule[a].time.localeCompare(schedule[b].time));
}

export function validateSchedule(schedule: Schedule) {
  const water = new Set<string>();
  for (const id of reminderIds) {
    const { time, enabled } = schedule[id];
    if (!isTime(time)) throw new Error('Revisa la hora de ' + reminderLabel(id) + '.');
    if (enabled && !mealFor(id)) {
      if (water.has(time)) throw new Error('Elige horas distintas para los avisos de agua.');
      water.add(time);
    }
  }
}

/** Un aviso vence tras 90 minutos. Los registros cuentan solo para la fecha consultada. */
export function dueReminders(state: ReminderState, now: Date, meals: Set<MealType>, waterTimes: number[]) {
  const date = todayLocalISODate(now);
  return enabledIds(state.schedule).filter(id => {
    const { time } = state.schedule[id];
    const stamp = new Date(date + 'T' + time + ':00').getTime();
    const age = now.getTime() - stamp;
    if (age < 0 || age >= 90 * 60000) return false;
    const d = state.dismissed[id];
    if (d && d.date === date && d.time === time && (!d.until || d.until > now.getTime())) return false;
    const meal = mealFor(id);
    return meal ? !meals.has(meal) : !waterTimes.some(ms => ms >= stamp - 30 * 60000 && ms <= now.getTime());
  });
}

/** Eventos diarios en hora local del calendario. Sin perfil, platos, mediciones ni datos de KAGE. */
export function calendarText(schedule: Schedule, now: Date) {
  validateSchedule(schedule);
  const ids = enabledIds(schedule);
  if (!ids.length) throw new Error('Activa algún aviso antes de exportar.');
  const stamp = now.toISOString().slice(0, 19).replace(/[-:]/g, '') + 'Z';
  const today = todayLocalISODate(now);
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//Kawsay//Avisos//ES'];
  for (const id of ids) {
    const { time } = schedule[id];
    const day = new Date(today + 'T' + time + ':00') > now ? today : addDays(today, 1);
    const title = 'Kawsay - ' + (mealFor(id) ? reminderLabel(id) : 'Agua');
    lines.push('BEGIN:VEVENT', 'UID:kawsay-' + id + '@kawsay.local', 'DTSTAMP:' + stamp,
      'DTSTART:' + day.replaceAll('-', '') + 'T' + time.replace(':', '') + '00',
      'DURATION:PT5M', 'RRULE:FREQ=DAILY', 'TRANSP:TRANSPARENT', 'SUMMARY:' + title,
      'BEGIN:VALARM', 'ACTION:DISPLAY', 'DESCRIPTION:' + title, 'TRIGGER:PT0S',
      'END:VALARM', 'END:VEVENT');
  }
  return [...lines, 'END:VCALENDAR', ''].join('\r\n');
}
