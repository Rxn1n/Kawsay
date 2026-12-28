import { useLiveQuery } from 'dexie-react-hooks';
import { weekShortages } from '../../core/pantry';
import { db } from '../../db/db';
import { useLocalDay } from '../../lib/lifecycle';
import { useState } from 'react';
import { Button, Card, Pill } from '../../components/ui';
import { formatNumber, formatShortDate } from '../../lib/format';
import type { MenuData } from '../../services/planner';
import { datesOf, shopping, type Week } from './week';

export function ShoppingList({ data, busy, save }: { data: MenuData; busy: boolean; save: (w: Week) => void }) {
  const [copy, setCopy] = useState<'ready' | 'copied' | 'manual'>('ready');
  const [net, setNet] = useState(false);
  const today = useLocalDay();
  const lots = useLiveQuery(() => db.pantry_lots.toArray(), []);
  const { byId, week, start } = data;
  const dates = datesOf(start);
  const required = net ? weekShortages(week, data.recorded, lots ?? [], today) : shopping(week);
  const list = required.map(i => {
    const food = byId.get(i.foodId)!;
    return { ...i, name: food.name + (food.brand ? ' · ' + food.brand : ''),
      done: !net && week.checked.includes(i.foodId), label: formatNumber(i.grams, Number.isInteger(i.grams) ? 0 : 1) + ' g' };
  }).sort((a, b) => a.name.localeCompare(b.name, 'es'));
  const pending = list.filter(i => !i.done);
  const text = ['Kawsay · ' + formatShortDate(start) + ' – ' + formatShortDate(dates[6]!),
    ...pending.map(i => '• ' + i.name + ' · ' + i.label)].join('\n');
  if (!Object.keys(week.meals).length) return <Card title="Lista de compras">
    <p className="text-sm text-muted">Añade un plato al menú para ver sus ingredientes aquí.</p>
  </Card>;
  return <Card title="Lista de compras" tone="sky" right={net ? <Pill tone="sky" text={list.length + ' pendientes'} /> : <Pill tone="sky" text={week.checked.length + ' de ' + list.length} />}>
    <div className="grid grid-cols-2 gap-2">
      {['Lista completa', 'Faltantes'].map((name, i) => <button key={name} type="button"
        aria-pressed={net === !!i} disabled={!lots}
        className={'tap rounded-xl p-2 text-sm font-semibold ' + (net === !!i ? 'bg-sky text-bg' : 'bg-elevated text-muted')}
        onClick={() => { setNet(!!i); setCopy('ready'); }}>{name}</button>)}
    </div>
    {net ? <p className="text-xs leading-5 text-muted">Comidas pendientes desde hoy en esta semana. Si anotaste algo en ese horario, se omite aunque el plato sea distinto. Se resta lo disponible hasta la fecha de cada plato. Las casillas de la lista completa no añaden existencias.</p> : <>
    <p className="text-xs leading-5 text-muted">Toda la semana, incluidos los platos registrados. Los gramos corresponden al estado indicado, por ejemplo, arroz ya cocido. Los platos preparados del catálogo cuentan como un solo producto.</p>
    <div className="h-1.5 overflow-hidden rounded-full bg-elevated">
      <div className="h-full rounded-full bg-sky" style={{ width: 100 * week.checked.length / list.length + '%' }} />
    </div>
    </>}
    <div className="divide-y divide-line">
      {list.map(i => <label key={i.foodId} className="flex min-h-12 items-center gap-3 py-2 text-sm text-ink">
        {!net && <input type="checkbox" className="h-5 w-5 shrink-0 accent-sky" disabled={busy} checked={i.done}
          onChange={() => {
            setCopy('ready');
            const checked = i.done ? week.checked.filter(id => id !== i.foodId) : [...week.checked, i.foodId];
            save({ ...week, checked });
          }} />}
        <span className={'min-w-0 flex-1 break-words ' + (i.done ? 'text-muted line-through' : '')}>{i.name}</span>
        <span className="font-semibold tabular-nums">{i.label}</span>
      </label>)}
    </div>
    {pending.length ? <Button variant="secondary" label={copy === 'copied' ? 'Pendientes copiados' : 'Copiar pendientes'}
      onClick={async () => {
        try { await navigator.clipboard.writeText(text); setCopy('copied'); }
        catch { setCopy('manual'); }
      }} /> : <p className="text-center text-sm text-accent">{net ? 'Sin faltantes para las comidas pendientes.' : 'Ya tienes todo lo de esta lista.'}</p>}
    {copy === 'manual' && <textarea className="rounded-xl bg-elevated p-2 text-sm text-ink" aria-label="Selecciona y copia los pendientes"
      readOnly rows={6} value={text} onFocus={e => e.target.select()} />}
  </Card>;
}
