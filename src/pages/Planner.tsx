import { navigate, useRoute } from '../router';
import { decodeSnapshot, planNames, scheduledFocus } from '../core/kage';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';

import { Icon } from '../components/Icon';
import { Button, Card, Loading, Notice, Page, Pill, confirmAction } from '../components/ui';
import { addDays, isValidISODate } from '../core/dateUtils';
import { useLocalDay } from '../lib/lifecycle';
import { db } from '../db/db';
import type { MealType } from '../db/models';
import { describeError } from '../db/resilience';
import { MenuEditor } from '../features/planner/MenuEditor';
import { ShoppingList } from '../features/planner/ShoppingList';
import { applyKageWeek, fillWeek, toggleTraining } from '../features/planner/ideas';
import { datesOf, monday, revise, slot, type Week } from '../features/planner/week';
import { formatLongDate, formatNumber, formatShortDate } from '../lib/format';
import { MEAL_TYPES, MEAL_TYPE_LABELS } from '../lib/nutrition';
import { recordWithStock } from '../services/pantry';
import { token, loadWeek, logPlanned, saveWeek, undoPlanned, type MenuData } from '../services/planner';

const days = ['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'];
const icons = { breakfast: '☕', lunch: '🍛', snack: '🍎', dinner: '🌙' };

export function Planner() {
  const today = useLocalDay();
  const { query } = useRoute();
  const requested = query.get('day') ?? '';
  const [date, setDate] = useState(isValidISODate(requested) && requested >= '1900-01-01' && requested <= '9998-12-31' ? requested : today);
  const kage = useLiveQuery(async () => {
    const link = await db.kage_link.get(1);
    return link ? decodeSnapshot(link.snapshot) : null;
  }, []);
  const [shopping, setShopping] = useState(query.has('shopping'));
  const [editing, setEditing] = useState<{ type: MealType; data: MenuData } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const start = monday(date);
  const data = useLiveQuery(() => loadWeek(db, start), [start]);
  if (!data || data.start !== start) return <Loading />;
  const { week, logged, foods } = data;
  const dates = datesOf(start);
  const end = dates[6]!;
  const training = week.training.includes(date);
  const count = Object.keys(week.meals).length;
  const available = dates.filter(d => d >= today).some(d => MEAL_TYPES.some(t => !week.meals[slot(d, t)] && !data.recorded.has(slot(d, t))));
  const select = (d: string) => { setError(''); setDate(d); };
  const run = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await action(); setEditing(null); }
    catch (e) { setError(describeError(e, 'No se pudo guardar. Inténtalo de nuevo.')); }
    finally { setBusy(false); }
  };
  const update = (fn: () => Week) => void run(() => saveWeek(db, start, fn(), data.revision));

  if (editing) {
    const changed = editing.data.revision !== data.revision;
    return <Page>
      {error && <Notice tone="error" text={error} />}
      {changed && !busy && <Notice tone="warn" text="El menú cambió en otra ventana. Cancela para ver la última versión." />}
      <MenuEditor data={editing.data} date={date} type={editing.type} busy={busy}
        cancel={() => { setEditing(null); setError(''); }}
        save={value => void run(async () => {
          const meals = { ...editing.data.week.meals };
          const key = slot(date, editing.type);
          if (value) meals[key] = value;
          else delete meals[key];
          await saveWeek(db, start, revise(editing.data.week, meals), editing.data.revision);
          window.scrollTo(0, 0);
        })} />
    </Page>;
  }

  return <Page title="Menú semanal">
    <Card tone="accent">
      <div className="flex items-center justify-between">
        <button className="rounded-full bg-elevated p-3 text-ink" aria-label="Semana anterior" disabled={busy}
          onClick={() => select(addDays(start, -7))}><Icon name="back" size={18} /></button>
        <div className="text-center">
          <h2 className="font-semibold text-ink">{formatShortDate(start)} – {formatShortDate(end)} · {end.slice(0, 4)}</h2>
          <button className="py-1 text-xs text-accent" disabled={busy} onClick={() => select(today)}>Volver a hoy</button>
        </div>
        <button className="rounded-full bg-elevated p-3 text-ink" aria-label="Semana siguiente" disabled={busy}
          onClick={() => select(addDays(start, 7))}><Icon name="forward" size={18} /></button>
      </div>
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-bg/70 p-1">
        {['Menú', 'Compras'].map((label, i) => <button key={label} disabled={busy} aria-pressed={shopping === !!i}
          className={'rounded-xl py-2.5 text-sm font-semibold ' + (shopping === !!i ? 'bg-elevated text-accent' : 'text-muted')}
          onClick={() => { setShopping(!!i); setError(''); }}>{label}</button>)}
      </div>
      <button className="tap text-left text-sm font-semibold text-accent" onClick={() => navigate('/pantry?day=' + date)}>Mi despensa →</button>
      <button className="tap text-left text-sm font-semibold text-violet" onClick={() => navigate('/week?day=' + date)}>Mi semana · Actividad y comidas →</button>
      {!shopping && <>
        <div className="grid grid-cols-7 gap-1">
          {dates.map((d, i) => {
            const active = date === d;
            const sport = week.training.includes(d);
            const planned = MEAL_TYPES.some(t => week.meals[slot(d, t)]);
            return <button key={d} disabled={busy} aria-label={formatLongDate(d) + (sport ? ', entrenamiento' : '') + (planned ? ', con menú' : '')}
              aria-pressed={active} onClick={() => select(d)}
              className={'flex flex-col items-center gap-1 rounded-2xl py-2 ' + (active ? 'bg-accent text-accent-ink' : 'text-ink')}>
              <span className="text-xs">{days[i]}</span>
              <strong className={sport ? 'underline decoration-2 underline-offset-2' : ''}>{Number(d.slice(-2))}</strong>
              <span className={'h-1.5 w-1.5 rounded-full ' + (planned ? (active ? 'bg-accent-ink' : 'bg-accent') : 'bg-transparent')} />
            </button>;
          })}
        </div>
        <label className="flex items-center justify-between gap-3 text-sm text-ink">
          <span><span className="block font-semibold first-letter:uppercase">{formatLongDate(date)}</span>
            Día de entrenamiento</span>
          <input type="checkbox" aria-label="Día de entrenamiento" checked={training} disabled={busy}
            className="h-5 w-5 accent-accent" onChange={() => update(() => toggleTraining(week, date, foods, data.recorded.has(slot(date, 'snack'))))} />
        </label>
        {kage && end >= today && <div className="rounded-2xl bg-violet/10 p-3">
          <p className="mb-2 text-sm font-semibold text-violet">RXN–KAGE · {date >= today ? planNames[scheduledFocus(kage, date)] : 'Plan semanal'}</p>
          <p className="mb-2 text-xs leading-5 text-muted">Días de actividad propuestos · {dates.filter(d => d >= today && scheduledFocus(kage, d) !== 'libre').map(formatShortDate).join(', ') || 'Ninguno'}</p>
          <Button label="Aplicar semana de KAGE" compact variant="secondary" disabled={busy} onClick={() => {
            if (confirmAction('¿Actualizar los días de entrenamiento de esta semana desde hoy? Se adaptan los snacks automáticos pendientes y se conservan las comidas personalizadas.')) {
              update(() => applyKageWeek(start, week, kage, foods, data.recorded, today));
            }
          }} />
        </div>}
        {available && <Button label={end === today ? 'Proponer platos para hoy' : start < today ? 'Proponer platos de hoy al domingo' : 'Completar semana con ideas'}
          disabled={busy} onClick={() => update(() => fillWeek(start, week, foods, today, data.recorded))} />}
        <p className="text-xs leading-5 text-muted">{count} platos en la semana. Las ideas solo llenan espacios libres. Marca los días de entrenamiento para adaptar los snacks automáticos.</p>
      </>}
    </Card>
    {error && <Notice tone="error" text={error} />}
    {shopping ? <ShoppingList key={start} data={data} busy={busy} save={w => update(() => w)} /> : <>
      <p className="text-xs leading-5 text-muted">Ideas flexibles con cantidades de ejemplo. Revisa los ingredientes y ajusta las porciones antes de registrar lo que comiste.</p>
      {MEAL_TYPES.map(type => {
        const key = slot(date, type);
        const meal = week.meals[key];
        const done = logged.has(key);
        return <Card key={key} title={MEAL_TYPE_LABELS[type]} emoji={icons[type]}
          right={<Button label={meal ? 'Editar' : 'Añadir'} variant="secondary" compact disabled={busy}
            onClick={() => { setError(''); setEditing({ type, data }); window.scrollTo(0, 0); }} />}>
          {meal && <>
            <h3 className="break-words font-semibold text-ink">{meal.name}</h3>
            <ul className="flex flex-col gap-1.5 text-sm text-muted">
              {meal.items.map((i, idx) => <li key={idx} className="flex justify-between gap-3">
                <span className="min-w-0 break-words">{data.byId.get(i.foodId)?.name ?? 'Ingrediente ausente'}</span>
                <span className="shrink-0 tabular-nums">{formatNumber(i.grams, Number.isInteger(i.grams) ? 0 : 1)} g</span>
              </li>)}
            </ul>
            {meal.note && <details><summary className="cursor-pointer py-1 text-sm text-accent">Preparación</summary>
              <p className="whitespace-pre-wrap break-words text-sm leading-6 text-muted">{meal.note}</p></details>}
            {!done && date <= today && <Button label="Registrar en el diario" compact variant="secondary" disabled={busy}
              onClick={() => {
                if (confirmAction('¿Registrar «' + meal.name + '» el ' + date + ' con estas cantidades?')) {
                  void run(() => recordWithStock(db, meal.items, token(date, type), true,
                    () => logPlanned(db, date, type, data.revision), confirmAction));
                }
              }} />}
          </>}
          {done && <div><Pill text="Ya registrado en el diario" tone="accent" />
            <p className="mt-2 text-xs text-muted">Los cambios del menú no modifican ese registro.</p>
            <button className="mt-1 py-2 text-sm text-accent" disabled={busy} onClick={() => {
              const ids = data.entries.get(key)!;
              if (confirmAction('¿Quitar del diario los ingredientes registrados desde este espacio el ' + date + ' (' + ids.length + ')? Se devolverán las cantidades descontadas de la despensa.')) {
                void run(() => undoPlanned(db, date, type, ids));
              }
            }}>Deshacer registro</button>
          </div>}
        </Card>;
      })}
    </>}
  </Page>;
}
