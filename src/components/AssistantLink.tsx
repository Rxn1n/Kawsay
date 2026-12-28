import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { todayLocalISODate } from '../core/dateUtils';
import { dueReminders, enabledIds, mealFor, reminderLabel } from '../core/reminders';
import { db } from '../db/db';
import { dismiss, useReminderClock, useReminders } from '../lib/reminderStore';
import { navigate, to } from '../router';
import { Icon } from './Icon';

export function AssistantLink({ today }: { today: string }) {
  const state = useReminders();
  const enabled = enabledIds(state.schedule);
  const [error, setError] = useState('');
  const active = enabled.length > 0;
  const now = useReminderClock(active);
  const logs = useLiveQuery(async () => {
    if (!active) return null;
    const [water, meals] = await Promise.all([
      db.hydration.where('logged_on').equals(today).toArray(),
      db.daily_meals.where('eaten_on').equals(today).toArray(),
    ]);
    return { today, water: water.map(r => Date.parse(r.created_at)), meals: new Set(meals.map(m => m.meal_type)) };
  }, [active, today]);
  const due = logs?.today === today && todayLocalISODate(now) === today ?
    dueReminders(state, now, logs.meals, logs.water) : [];
  const id = due[0];
  const type = id && mealFor(id);
  const time = id ? state.schedule[id].time : '';
  const skip = (delay: boolean) => {
    try { if (id) dismiss(id, time, today, delay); setError(''); }
    catch (e) { setError((e as Error).message); }
  };
  return <section className="rounded-2xl border border-accent/25 bg-accent/5 p-2">
    <div className="flex items-center gap-1">
      <button className="tap flex min-w-0 flex-1 items-center gap-3 px-2 text-left" onClick={() => navigate('/assistant')}>
        <Icon name="spark" className="text-accent" />
        <span className="flex flex-1 flex-col"><strong className="text-sm">Asistente de hoy</strong>
          <span className="text-xs text-muted">Ideas según tu despensa y actividad</span></span>
        <Icon name="forward" size={14} className="text-muted" />
      </button>
      <button className="tap grid size-11 shrink-0 place-items-center rounded-xl bg-elevated text-accent" aria-label="Recordatorios" onClick={() => navigate('/reminders')}>
        <Icon name="bell" size={20} />
      </button>
    </div>
    {id && <div className="mt-2 border-t border-line px-1 pt-3">
      <p role="status" className="text-sm font-semibold">{time} · {type ? reminderLabel(id) : 'Pausa para agua'}{due.length > 1 && ' · +' + (due.length - 1)}</p>
      <div className="flex flex-wrap items-center justify-between gap-1 text-xs font-semibold">
        <button className="tap min-h-11 text-accent" onClick={() => type ? navigate(to('/food/search', { mealType: type })) :
          document.querySelector('.water-card')?.scrollIntoView({ block: 'center' })}>{type ? 'Registrar' : 'Ver agua'}</button>
        {now.getTime() - Date.parse(today + 'T' + time + ':00') < 80 * 60000 &&
          <button className="tap min-h-11 text-muted" onClick={() => skip(true)}>En 10 min</button>}
        <button className="tap min-h-11 text-muted" onClick={() => skip(false)}>Omitir hoy</button>
      </div>
    </div>}
    {error && <p role="alert" className="text-sm text-warn">{error}</p>}
  </section>;
}
