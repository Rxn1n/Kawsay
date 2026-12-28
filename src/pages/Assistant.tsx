import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Button, Card, Loading, Notice, Page } from '../components/ui';
import { Icon } from '../components/Icon';
import { db } from '../db/db';
import type { MealType } from '../db/models';
import { describeError } from '../db/resilience';
import { formatNumber } from '../lib/format';
import { useLocalDay } from '../lib/lifecycle';
import { defaultMealType, MEAL_TYPE_LABELS, MEAL_TYPES } from '../lib/nutrition';
import { navigate, to } from '../router';
import { issues } from '../services/kageSync';
import { dailyAssistant, planIdea } from '../services/assistant';

const grams = (amount: number) => formatNumber(amount, Number.isInteger(amount) ? 0 : 1) + ' g';

export default function Assistant() {
  const today = useLocalDay();
  return <DayIdeas key={today} today={today} />;
}

function DayIdeas({ today }: { today: string }) {
  const [type, setType] = useState<MealType>(() => defaultMealType());
  const [limit, setLimit] = useState(3);
  const [stockOnly, setStockOnly] = useState(false);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const result = useLiveQuery(async () => {
    try { return { data: await dailyAssistant(db, today, type) }; }
    catch (e) { return { error: describeError(e) }; }
  }, [today, type]);
  if (result?.error) return <Page title="Asistente de hoy"><Notice tone="error" text={result.error} /></Page>;
  const data = result?.data;
  if (!data || data.type !== type || data.today !== today) return <Loading />;
  const { info, planned, recorded, options, stock, names, reserved, previous } = data;
  const label = MEAL_TYPE_LABELS[type];
  const choices = options.filter(o => !stockOnly || o.coverage === 2);
  const save = async (index: number) => {
    if (busy) return;
    setError(''); setMessage(''); setBusy(true);
    try {
      await planIdea(db, data, index);
      setMessage('Añadido al menú de hoy. El diario y la despensa siguen intactos.');
    } catch (e) { setError(describeError(e)); }
    finally { setBusy(false); }
  };
  return <Page title="Asistente de hoy">
    <Card tone="accent" title={info.source ? info.title : 'Tu día'} icon="spark"
      right={<button className="tap grid size-11 place-items-center rounded-xl bg-elevated text-accent"
        aria-label="Recordatorios" onClick={() => navigate('/reminders')}><Icon name="bell" /></button>}>
      <p className="text-sm text-muted">{info.source ? (info.actual ? 'Actividad registrada' : 'Actividad prevista') + ' · ' + info.source : 'Sin actividad anotada para hoy.'}</p>
      {info.training && <p className="text-sm text-ink">En Snack encontrarás opciones para llevar al entrenamiento.</p>}
      <div className="grid grid-cols-2 gap-2">
        <button className="tap rounded-xl bg-card p-3 text-left text-sm" onClick={() => navigate(to('/week', { day: today }))}>
          <span className="block text-xs text-muted">Agua registrada</span>{data.water ? data.water + ' ml' : 'Sin registro'}</button>
        <button className="tap rounded-xl bg-card p-3 text-left text-sm" onClick={() => navigate('/progress')}>
          <span className="block text-xs text-muted">Bienestar</span>{data.checkIn ? 'Ver registro' : 'Anotar mi día'}</button>
      </div>
      {data.issue && <Notice tone="warn" text={issues[data.issue]} />}
      <Button compact variant="ghost" label={data.linked ? 'Ver calendario RXN–KAGE' : 'Conectar RXN–KAGE'} onClick={() => navigate('/kage')} />
    </Card>
    <div className="grid grid-cols-2 gap-2" role="group" aria-label="Comida de hoy">
      {MEAL_TYPES.map(t => <button key={t} type="button" aria-pressed={type === t} disabled={busy}
        className={'tap min-h-11 rounded-xl text-sm font-semibold ' + (type === t ? 'bg-accent text-accent-ink' : 'bg-elevated text-ink')}
        onClick={() => { setType(t); setLimit(3); setMessage(''); setError(''); setStockOnly(false); }}>{MEAL_TYPE_LABELS[t]}</button>)}
    </div>
    {message && <div role="status"><Notice tone="success" text={message} /></div>}
    {error && <Notice tone="error" text={error} />}
    {planned || recorded ? <Card title={recorded ? label + ' registrado' : label + ' en tu menú'} icon="checkCircle">
      {planned && <strong>{planned.name}</strong>}
      <p className="text-sm text-muted">{recorded ? 'Ya hay registros para esta comida. Puedes revisarlos en Mi semana.' :
        'Puedes revisar los ingredientes, ajustar el plato o registrarlo desde el menú.'}</p>
      <Button label={recorded ? 'Revisar mi semana' : 'Abrir menú del día'}
        onClick={() => navigate(to(recorded ? '/week' : '/planner', { day: today }))} />
    </Card> : <>
      <div className="flex flex-col gap-2">
        <h2 className="text-lg font-bold">Ideas para hoy</h2>
        <p className="text-sm leading-5 text-muted">{stock ? 'Primero verás las ideas que puedes preparar con lo disponible.' :
          'Sin existencias vigentes en la despensa. Estas ideas son del catálogo y de tus recetas.'}
          {reserved && ' Se apartan los ingredientes del menú pendiente hasta el domingo.'}</p>
        <details className="text-sm text-muted">
          <summary className="cursor-pointer py-2 font-semibold text-accent">¿Cómo se eligen?</summary>
          <p>En los 7 días anteriores anotaste esta comida en {previous} {previous === 1 ? 'día' : 'días'}. Las ideas consideran ingredientes que se repiten, favoritos, vencimientos y actividad. Todo se calcula en el dispositivo.</p>
          <p className="mt-2">Las cantidades son ejemplos editables. Cada propuesta se calcula por separado. Revisa ingredientes y alérgenos antes de elegir.</p>
        </details>
        {stock && <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={stockOnly} className="size-5 accent-accent" onChange={e => { setStockOnly(e.target.checked); setLimit(3); }} />Solo con lo disponible</label>}
      </div>
      {!choices.length && <Notice text="No hay una receta completa con estas existencias. Revisa la despensa o muestra todas las opciones." />}
      {choices.slice(0, limit).map(({ meal, index, reasons, coverage, missing }) =>
        <Card key={type + index} title={meal.name} icon="meal">
          {stock && <strong className={'text-sm ' + (coverage === 2 ? 'text-accent' : 'text-sun')}>
            {coverage === 2 ? 'Tienes todos los ingredientes' : 'Falta en despensa · ' + missing.map(i => names.get(i.foodId) + ' (' + grams(i.grams) + ')').join(', ')}</strong>}
          {!!reasons.length && <ul className="space-y-1 text-xs text-muted">
            {reasons.map(reason => <li key={reason}>{reason}</li>)}</ul>}
          <details className="text-sm">
            <summary className="cursor-pointer py-2 font-semibold text-accent">Ingredientes y cantidades</summary>
            {meal.items.map(i => <p key={i.foodId} className="flex justify-between gap-2 border-b border-line py-2"><span>{names.get(i.foodId)}</span><span className="shrink-0 text-muted">{grams(i.grams)}</span></p>)}
            {meal.note && <p className="mt-2 text-muted">{meal.note}</p>}
          </details>
          <Button label={'Añadir al menú · ' + label} disabled={busy} variant="secondary" onClick={() => void save(index)} />
        </Card>)}
      {choices.length > limit && <Button label="Más ideas" variant="ghost" onClick={() => setLimit(limit + 3)} />}
    </>}
    <Button label="Revisar despensa" icon="basket" variant="secondary" onClick={() => navigate('/pantry')} />
  </Page>;
}
