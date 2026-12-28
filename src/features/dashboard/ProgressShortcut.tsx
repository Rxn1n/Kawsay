import { addDays } from '../../core/dateUtils';
import { decodeSnapshot } from '../../core/kage';
import { useLiveQuery } from 'dexie-react-hooks';
import { Icon } from '../../components/Icon';
import { activities, timeLabel } from '../../core/checkIn';
import { db } from '../../db/db';
import { navigate } from '../../router';

export function ProgressShortcut({ today }: { today: string }) {
  const lots = useLiveQuery(() => db.pantry_lots.toArray(), []);
  const soon = lots?.filter(l => l.expires && l.expires >= today && l.expires <= addDays(today, 3)).length ?? 0;
  const entry = useLiveQuery(() => db.check_ins.get(today), [today]);
  const kage = useLiveQuery(async () => {
    const row = await db.kage_link.get(1);
    return row ? decodeSnapshot(row.snapshot).days[today] : null;
  }, [today]);
  const summary = entry || kage ? [
    entry?.sleep_min != null ? timeLabel(entry.sleep_min) + ' de sueño' : '',
    entry?.energy != null ? 'Energía ' + entry.energy + '/5' : '',
    entry?.recovery != null ? 'Recuperación ' + entry.recovery + '/5' : '',
    entry?.activity ? activities[entry.activity] : kage ? 'KAGE · ' + activities[kage.activity] : '',
  ].filter(Boolean).join(' · ') : '';
  const links = [
    { path: '/planner', title: 'Menú semanal', icon: 'meal', note: 'Platos y compras', color: 'text-accent' },
    { path: '/progress', title: 'Mi progreso', icon: 'trend', note: summary || (entry ? 'Día guardado · Ver informe' : 'Energía y descanso'), color: 'text-violet' },
    { path: '/pantry', title: 'Mi despensa', icon: 'basket', note: soon ? soon + ' por vencer' : lots?.length ? lots.length + ' lotes' : 'Alimentos y recetas', color: 'text-sun' },
    { path: '/week', title: 'Mi semana', icon: 'calendar', note: 'Resumen semanal', color: 'text-sky' },
  ] as const;
  return <nav className="day-links grid grid-cols-2 gap-2" aria-label="Organización y progreso">
    {links.map(link => <button type="button" key={link.path} className="tap" onClick={() => navigate(link.path)}>
      <span className={'flex w-full items-center justify-between ' + link.color}>
        <Icon name={link.icon} size={20} /><Icon name="forward" size={14} className="text-muted" />
      </span>
      <span className="font-semibold text-ink">{link.title}</span>
      <span className="text-xs leading-4 text-muted">{link.note}</span>
    </button>)}
  </nav>;
}
