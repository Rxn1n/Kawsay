import { useEffect, useState, useSyncExternalStore } from 'react';
import { readReminders, validateSchedule, type ReminderId, type ReminderState, type Schedule } from '../core/reminders';
import { todayLocalISODate } from '../core/dateUtils';
import { whileVisible } from './lifecycle';

const key = 'kawsay.reminders.v1';
function load() {
  try { return readReminders(localStorage.getItem(key)); } catch { return readReminders(null); }
}
let current = load();
const listeners = new Set<() => void>();
function update(next: ReminderState) {
  current = next;
  listeners.forEach(f => f());
}
const subscribe = (fn: () => void) => {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
};
if (typeof window !== 'undefined') window.addEventListener('storage', e => {
  if (!e.key || e.key === key) update(load());
});

export const useReminders = () => useSyncExternalStore(subscribe, () => current);
export function resetReminders() {
  try { localStorage.removeItem(key); } catch { /* El navegador puede bloquear la escritura. */ }
  update(readReminders(null));
}

function persist(next: ReminderState) {
  try { localStorage.setItem(key, JSON.stringify(next)); }
  catch { throw new Error('El navegador no permitió guardar los avisos en este dispositivo.'); }
  update(next);
}

export function setSchedule(schedule: Schedule, previous: Schedule) {
  validateSchedule(schedule);
  const state = load();
  if (JSON.stringify(state.schedule) !== JSON.stringify(previous)) {
    update(state);
    throw new Error('Los avisos cambiaron en otra ventana. Recarga los horarios antes de guardar.');
  }
  const dismissed = { ...state.dismissed };
  for (const id of Object.keys(dismissed) as ReminderId[]) {
    if (!schedule[id].enabled || schedule[id].time !== dismissed[id]?.time) delete dismissed[id];
  }
  persist({ schedule, dismissed });
}

export function dismiss(id: ReminderId, time: string, date: string, delay: boolean) {
  const state = load();
  if (date !== todayLocalISODate() || time !== state.schedule[id].time) return;
  const until = delay ? Date.now() + 10 * 60000 : 0;
  persist({ schedule: state.schedule, dismissed: { ...state.dismissed, [id]: { date, time, until } } });
}

export function useReminderClock(active: boolean) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    if (!active) return;
    return whileVisible(() => {
      let timer: ReturnType<typeof setTimeout>;
      const refresh = () => {
        clearTimeout(timer);
        setNow(new Date());
        timer = setTimeout(refresh, 60000 - Date.now() % 60000);
      };
      refresh();
      window.addEventListener('focus', refresh);
      return () => { clearTimeout(timer); window.removeEventListener('focus', refresh); };
    });
  }, [active]);
  return now;
}
