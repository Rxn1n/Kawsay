import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Icon, type IconName } from '../components/Icon';
import { Button, Card, Loading, Notice, Page } from '../components/ui';
import { addDays } from '../core/dateUtils';
import { db } from '../db/db';
import type { MealRow, MealType } from '../db/models';
import { describeError } from '../db/resilience';
import { formatLongDate } from '../lib/format';
import { useLocalDay } from '../lib/lifecycle';
import { MEAL_TYPES, MEAL_TYPE_LABELS } from '../lib/nutrition';
import { navigate, to, useRoute } from '../router';
import { earliest, isMenu, journalDate, moveEntry, readJournal } from '../services/journal';

const icons: Record<MealType, IconName> = { breakfast: 'cup', lunch: 'meal', snack: 'fruit', dinner: 'moon' };
function time(stamp: string) {
  const date = new Date(stamp);
  return stamp && Number.isFinite(date.getTime())
    ? date.toLocaleTimeString('es-EC', { hour: '2-digit', minute: '2-digit', hour12: false }) : '';
}

function details(row: MealRow) {
  const grams = row.grams == null ? '' : row.grams.toLocaleString('es-EC', { maximumFractionDigits: 2 }) + ' g';
  const portion = row.portion_label?.trim();
  return [time(row.created_at), portion === grams ? '' : portion, grams, isMenu(row) ? 'Menú semanal' : '']
    .filter(Boolean).join(' · ');
}

export default function Journal() {
  const today = useLocalDay();
  const { query } = useRoute();
  const date = journalDate(query.get('day') ?? '', today);
  return <Page title="Mi diario"><Day key={date} date={date} today={today} /></Page>;
}

function Day({ today, date }: { today: string; date: string }) {
  const data = useLiveQuery(() => readJournal(db, date), [date]);
  const [editing, setEditing] = useState<MealRow | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const feedback = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (notice || error) feedback.current?.scrollIntoView({ block: 'nearest' });
  }, [notice, error]);
  const current = date === today;
  const select = (day: string) => {
    if (!busy && day !== date && journalDate(day, today) === day) {
      navigate(day === today ? '/journal' : to('/journal', { day }), { replace: true });
    }
  };
  const move = async (type: MealType) => {
    if (!editing || busy) return;
    setBusy(true);
    try {
      await moveEntry(db, editing, type);
      setNotice(editing.food_name + ' se movió a ' + MEAL_TYPE_LABELS[type].toLowerCase() + '.');
    } catch (e) { setError(describeError(e)); }
    finally { setEditing(null); setBusy(false); }
  };
  if (!data) return <Loading />;
  return <>
    <section className="journal-date" aria-label="Elegir día">
      <div className="flex items-center justify-between gap-2">
        <button type="button" disabled={busy || date === earliest} aria-label="Día anterior" onClick={() => select(addDays(date, -1))}><Icon name="back" /></button>
        <div className="min-w-0 flex-1 text-center">
          <p className="text-xs font-semibold uppercase tracking-widest text-accent">{current ? 'Hoy' : date.slice(0, 4)}</p>
          <h2 className="mt-1 font-bold first-letter:uppercase">{formatLongDate(date)}</h2>
        </div>
        <button type="button" aria-label="Día siguiente" disabled={busy || current} onClick={() => select(addDays(date, 1))}><Icon name="forward" /></button>
      </div>
      <div className="mt-3 flex items-center justify-center gap-3">
        <input type="date" value={date} min={earliest} max={today} aria-label="Fecha del diario" disabled={busy} onChange={e => select(e.target.value)} />
        {!current && <button type="button" className="text-sm font-semibold text-accent" disabled={busy} onClick={() => select(today)}>Hoy</button>}
      </div>
      <div className="journal-summary">
        <span><Icon name="meal" size={18} />{data.count} {data.count === 1 ? 'entrada' : 'entradas'}</span>
        <span className="text-sky"><Icon name="drop" size={18} />{data.ml} ml</span>
      </div>
    </section>
    {(notice || error) && <div ref={feedback} role="status">
      <Notice tone={error ? 'error' : 'success'} text={error || notice} />
    </div>}
    {!data.count && !data.water.length && <p className="py-3 text-center text-sm text-muted">Sin registros para este día.</p>}
    {data.sections.map(({ type, items }) => items.length ? (
      <Card key={type} title={MEAL_TYPE_LABELS[type]} icon={icons[type]}>
        <ul className="divide-y divide-line">
          {items.map(row => <li key={row.id} className="py-2 first:pt-0 last:pb-0">
            <div className="flex items-center gap-2">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{row.food_name}</p>
                <p className="text-sm text-muted">{details(row)}</p>
              </div>
              {!isMenu(row) && <button type="button" className="tap min-h-11 px-2 text-sm font-semibold text-accent"
                disabled={busy} aria-label={'Mover ' + row.food_name} aria-expanded={editing?.id === row.id}
                onClick={() => { setError(''); setNotice(''); setEditing(editing?.id === row.id ? null : row); }}>Mover</button>}
            </div>
            {editing?.id === row.id && <div className="mt-2 grid grid-cols-2 gap-2 rounded-xl bg-elevated p-2">
              {MEAL_TYPES.filter(t => t !== type).map(t => <Button key={t} label={MEAL_TYPE_LABELS[t]} compact
                disabled={busy} variant="secondary" onClick={() => void move(t)} />)}
              <Button label="Cancelar" compact variant="ghost" disabled={busy} onClick={() => setEditing(null)} />
            </div>}
          </li>)}
        </ul>
      </Card>
    ) : null)}
    {data.water.length > 0 && <Card title="Hidratación" icon="drop">
      <ul className="flex flex-wrap gap-2">{data.water.map(w => <li key={w.id} className="rounded-xl bg-elevated px-3 py-2 text-sm">
        <span className="text-muted">{time(w.created_at)}</span> · {w.ml} ml</li>)}</ul>
    </Card>}
    {current && <Button label="Agregar comida" icon="plus" onClick={() => navigate('/food/search')} />}
    <Button label="Abrir menú del día" icon="calendar" variant="secondary" onClick={() => navigate(to('/planner', { day: date }))} />
  </>;
}
