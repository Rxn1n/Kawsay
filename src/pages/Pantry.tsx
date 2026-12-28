import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';
import { Button, Card, Chip, Loading, Notice, NumberField, Page, TextField, confirmAction } from '../components/ui';
import { addDays, isValidISODate } from '../core/dateUtils';
import { available, byExpiry, type Lot } from '../core/pantry';
import { db } from '../db/db';
import type { MealType } from '../db/models';
import { searchFoods } from '../db/repositories';
import { describeError } from '../db/resilience';
import { monday, revise, slot, type PlannedMeal } from '../features/planner/week';
import { formatNumber } from '../lib/format';
import { useLocalDay } from '../lib/lifecycle';
import { MEAL_TYPES, MEAL_TYPE_LABELS, parseDecimal } from '../lib/nutrition';
import { navigate, to, useRoute } from '../router';
import { pantryIdeas, removeLot, saveLot } from '../services/pantry';
import { loadWeek, saveWeek } from '../services/planner';

const field = 'mt-1 block w-full min-w-0 rounded-xl border border-line bg-elevated p-3 text-base text-ink';
const quantity = (g: number) => formatNumber(g, Number.isInteger(g) ? 0 : 1) + ' g';
const dateLabel = (s: string) => s.split('-').reverse().join('/');

export default function Pantry() {
  const today = useLocalDay();
  const requested = useRoute().query.get('day') ?? '';
  const [date, setDate] = useState(isValidISODate(requested) && requested >= today && requested < '9999' ? requested : today);
  const [type, setType] = useState<MealType>('lunch');
  const [ideas, setIdeas] = useState(false);
  const [all, setAll] = useState(false);
  const [filter, setFilter] = useState<'all' | 'soon' | 'expired'>('all');
  const [form, setForm] = useState(false);
  const [original, setOriginal] = useState<Lot>();
  const [chosen, setChosen] = useState<number>();
  const [query, setQuery] = useState('');
  const [amount, setAmount] = useState('');
  const [expiry, setExpiry] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const pending = useRef(false);
  const validDay = isValidISODate(date) && date >= today && date < '9999';
  const data = useLiveQuery(async () => {
    const lots = (await db.pantry_lots.toArray()).sort(byExpiry);
    const rows = new Map((await db.food_catalog.toArray()).map(f => [f.id, f]));
    const options = ideas && validDay ? await pantryIdeas(db, lots, date) : [];
    return { lots, rows, options, date };
  }, [ideas, date, validDay]);
  const matches = useLiveQuery(() => form && !chosen ? searchFoods(db, query, 40) : Promise.resolve([]), [query, form, chosen]);
  if (!data) return <Loading />;
  const { rows, lots, options } = data;
  const name = (id: number) => {
    const f = rows.get(id);
    return f ? f.name + (f.brand ? ' · ' + f.brand : '') : 'Alimento ausente';
  };
  const soon = (lot: Lot) => !!lot.expires && available(lot, today) && lot.expires <= addDays(today, 3);
  const expired = lots.filter(l => !available(l, today));
  const near = lots.filter(soon);
  const visible = filter === 'expired' ? expired : filter === 'soon' ? near : lots;
  const run = async (fn: () => Promise<void>) => {
    if (pending.current) return;
    pending.current = true;
    setBusy(true);
    setError('');
    try { await fn(); }
    catch (e) { setError(describeError(e)); }
    finally { pending.current = false; setBusy(false); }
  };
  const open = (lot?: Lot) => {
    setOriginal(lot);
    setChosen(lot?.food_id);
    setQuery('');
    setAmount(lot ? String(lot.grams) : '');
    setExpiry(lot?.expires ?? '');
    setError('');
    setForm(true);
    window.scrollTo(0, 0);
  };
  const plan = (meal: PlannedMeal) => void run(async () => {
    if (!validDay || date !== data.date) throw new Error('Revisa la fecha del menú.');
    const start = monday(date);
    const menu = await loadWeek(db, start);
    const key = slot(date, type);
    if (menu.logged.has(key)) throw new Error('Ya registraste esa comida. Elige otro horario.');
    const prior = menu.week.meals[key];
    if (prior && !confirmAction('¿Reemplazar «' + prior.name + '» por «' + meal.name + '» en el menú?')) return;
    const week = revise(menu.week, { ...menu.week.meals, [key]: { ...meal, automatic: false } });
    await saveWeek(db, start, week, menu.revision);
    navigate(to('/planner', { day: date }));
  });
  const results = matches?.filter(f => rows.has(f.id) && !rows.get(f.id)?.recipe_json).slice(0, 8);
  if (form) return <Page title={original ? 'Editar lote' : 'Añadir a la despensa'}>
    <Card title="Alimento">
      {chosen ? <>
        <p className="break-words font-semibold text-ink">{name(chosen)}</p>
        {!original && <Button compact label="Cambiar alimento" variant="ghost" onClick={() => setChosen(undefined)} />}
        <NumberField label="Cantidad disponible" suffix="g" value={amount} onChange={setAmount} />
        <p className="text-xs text-muted">Usa gramos y el estado indicado en el nombre del alimento, por ejemplo, arroz ya cocido.</p>
        <label className="block min-w-0 text-sm text-muted">Caducidad (opcional)
          <input className={field} type="date" value={expiry} onChange={e => setExpiry(e.target.value)} />
        </label>
        {expiry && expiry < today && <Notice tone="warn" text="Esa fecha ya pasó. Este lote no contará como disponible." />}
      </> : <>
        <TextField label="Buscar alimento" placeholder="Arroz, huevo, avena…" value={query} onChange={setQuery} />
        {results?.map(f => <button key={f.id} type="button" className="tap break-words rounded-xl bg-elevated p-3 text-left text-sm text-ink"
          onClick={() => setChosen(f.id)}>{name(f.id)}</button>)}
        {results?.length === 0 && <p className="text-sm text-muted">Prueba otro nombre o crea el alimento desde Buscar. Guarda las recetas por ingredientes.</p>}
      </>}
    </Card>
    {error && <Notice tone="error" text={error} />}
    {chosen && <Button label="Guardar lote" loading={busy} onClick={() => void run(async () => {
      await saveLot(db, chosen, parseDecimal(amount), expiry || null, original);
      setForm(false);
      setFilter('all');
    })} />}
    <Button label="Cancelar" disabled={busy} variant="secondary" onClick={() => { setForm(false); setError(''); }} />
  </Page>;

  return <Page title="Mi despensa">
    <Card tone="accent">
      <div className="grid grid-cols-3 gap-1 text-center">
        {([['all', 'Lotes', lots.length], ['soon', 'Por vencer', near.length], ['expired', 'Vencidos', expired.length]] as const).map(([id, label, count]) =>
          <button key={id} type="button" aria-pressed={!ideas && filter === id}
            className={'tap rounded-xl py-2 ' + (!ideas && filter === id ? 'bg-elevated' : '')}
            onClick={() => { setIdeas(false); setFilter(id); setError(''); }}>
            <span className={'block text-2xl font-bold ' + (id === 'expired' ? 'text-coral' : id === 'soon' ? 'text-sun' : 'text-accent')}>{count}</span>
            <span className="text-xs text-ink">{label}</span>
          </button>)}
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Button label="Añadir lote" onClick={() => { setIdeas(false); open(); }} />
        <Button variant="secondary" label={ideas ? 'Ver inventario' : 'Qué preparar'} onClick={() => { setError(''); setIdeas(!ideas); }} />
      </div>
      <button className="tap text-sm font-semibold text-sky" onClick={() => navigate(to('/planner', { day: validDay ? date : today, shopping: 1 }))}>Abrir lista de compras →</button>
    </Card>
    {error && <Notice tone="error" text={error} />}
    {!ideas ? <>
      <p className="px-1 text-xs leading-5 text-muted">Se muestran primero los lotes más próximos a vencer. El aviso incluye hoy y los próximos tres días. Los vencidos quedan fuera de los cálculos.</p>
      {!visible.length && <Card title={lots.length ? 'Sin lotes en este filtro' : 'Empieza con lo que tienes'}>
        <p className="text-sm text-muted">{lots.length ? 'Pulsa Lotes para volver a ver todo.' : 'Añade cada compra por separado para distinguir cantidades y fechas.'}</p>
      </Card>}
      {expired.length > 0 && filter === 'all' && <button type="button" className="tap text-left text-sm text-coral"
        onClick={() => setFilter('expired')}>Revisar lotes vencidos ({expired.length}) →</button>}
      {visible.map(l => <Card key={l.id}>
        <div className="flex items-start justify-between gap-2">
          <strong className="min-w-0 break-words text-ink">{name(l.food_id)}</strong>
          <span className="shrink-0 font-semibold text-accent">{quantity(l.grams)}</span>
        </div>
        <p className={'text-sm ' + (!available(l, today) ? 'text-coral' : soon(l) ? 'text-sun' : 'text-muted')}>
          {!l.expires ? 'Sin fecha' : l.expires === today ? 'Vence hoy' :
            (l.expires < today ? 'Venció el ' : 'Vence el ') + dateLabel(l.expires)}
        </p>
        <div className="flex justify-between">
          <Button compact variant="secondary" disabled={busy} label="Editar lote" onClick={() => open(l)} />
          <Button compact variant="ghost" disabled={busy} label="Quitar lote" onClick={() => {
            if (confirmAction('¿Quitar este lote de ' + name(l.food_id) + ' de la despensa?')) void run(() => removeLot(db, l));
          }} />
        </div>
      </Card>)}
    </> : <>
      <Card title="Qué preparar">
        <label className="block min-w-0 text-sm text-muted">Día del menú
          <input className={field} type="date" min={today} value={date} onChange={e => setDate(e.target.value)} />
        </label>
        <div className="flex flex-wrap gap-1">{MEAL_TYPES.map(t => <Chip key={t} label={MEAL_TYPE_LABELS[t]} selected={t === type} onClick={() => setType(t)} />)}</div>
        <p className="text-xs leading-5 text-muted">Cada opción se calcula por separado con los lotes válidos ese día. Planificar no reserva ni descuenta ingredientes. En Compras puedes comprobar si alcanza para toda la semana.</p>
      </Card>
      {!validDay ? <Notice text="Elige hoy o una fecha posterior." /> : data.date !== date ? <Loading /> : !options.length ?
        <Notice text="No hay recetas que coincidan con los lotes disponibles. Añade ingredientes o crea una receta en Mis comidas." /> :
        options.slice(0, all ? options.length : 6).map(({ meal, missing }, idx) => <Card key={idx} title={meal.name}>
          <p className={'text-sm font-semibold ' + (missing.length ? 'text-sun' : 'text-accent')}>{missing.length ? 'Falta comprar' : 'Tienes todo'}</p>
          {missing.map(i => <p key={i.foodId} className="text-sm text-ink">{name(i.foodId)} · {quantity(i.grams)}</p>)}
          <details className="text-sm text-muted"><summary className="cursor-pointer text-sky">Ver ingredientes</summary>
            {meal.items.map((i, n) => <p key={n}>{name(i.foodId)} · {quantity(i.grams)}</p>)}
            {meal.note && <p className="mt-2">{meal.note}</p>}
          </details>
          <Button variant="secondary" disabled={busy} label="Añadir al menú" onClick={() => plan(meal)} />
        </Card>)}
      {options.length > 6 && <Button variant="ghost" label={all ? 'Mostrar menos' : 'Ver más recetas'} onClick={() => setAll(!all)} />}
    </>}
  </Page>;
}
