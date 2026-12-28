import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, Card, Loading, Notice, Page } from '../components/ui';
import { newEntry, timeLabel } from '../core/checkIn';
import { addDays, isValidISODate, todayLocalISODate } from '../core/dateUtils';
import { db } from '../db/db';
import { describeError } from '../db/resilience';
import { WaterCard } from '../features/dashboard/WaterCard';
import { monday } from '../features/planner/week';
import { DailyEntry } from '../features/progress/DailyEntry';
import { quantity, WeekReport } from '../features/progress/WeekReport';
import { displayValue } from '../features/progress/report';
import { formatLongDate, formatShortDate } from '../lib/format';
import { useLocalDay } from '../lib/lifecycle';
import { MEAL_TYPE_LABELS } from '../lib/nutrition';
import { navigate, to, useRoute } from '../router';
import { issues } from '../services/kageSync';
import { labels, metricValue, minutesOf } from '../services/progress';
import { acceptMenu, loadCalendar, previewMenu, type CalendarData, type MenuPreview } from '../services/weekView';

type DateInfo = CalendarData['days'][number];

function MenuChanges({ draft }: { draft: MenuPreview }) {
  return <>
    <p className="text-sm leading-5 text-muted">Solo se completan horarios libres desde hoy. En días de actividad se proponen snacks para llevar. Se conservan las comidas personalizadas y las ya registradas.</p>
    {!draft.changes.length && <Notice text="No hay cambios pendientes para esta semana." />}
    {draft.changes.map(d => <div key={d.date} className="rounded-2xl bg-elevated p-3">
      <strong className="text-sm text-ink">{formatShortDate(d.date)} · {d.activity === 'Sin registro' ? 'Sin actividad indicada' : d.activity}</strong>
      {d.changed && <p className="text-xs text-violet">{d.training ? 'Marcar entrenamiento' : 'Quitar marca de entrenamiento'} · {d.source}</p>}
      {d.dishes.map(i => <p key={i.type} className="mt-1 break-words text-xs leading-5 text-muted">
        {MEAL_TYPE_LABELS[i.type]} · {i.prior && <s>{i.prior}</s>} <span className="text-ink">{i.name}</span>
      </p>)}
    </div>)}
    {draft.changes.length > 0 && <details>
      <summary className="cursor-pointer text-sm font-semibold text-sky">Faltantes de la semana · {draft.missing.length}</summary>
      {draft.missing.map(i => <p key={i.foodId} className="mt-1 break-words text-sm text-muted">{i.name} · {i.grams} g</p>)}
      <p className="mt-2 text-xs text-muted">Se considera la fecha de cada lote. Guardar el menú no descuenta existencias.</p>
    </details>}
  </>;
}

export default function WeekView() {
  const today = useLocalDay();
  const requested = useRoute().query.get('day') ?? '';
  const date = isValidISODate(requested) && requested >= '1900-01-01' && requested < '9999' ? requested : today;
  const start = monday(date);
  const [editing, setEditing] = useState<DateInfo | null>(null);
  const [water, setWater] = useState(false);
  const [draft, setDraft] = useState<MenuPreview | null>(null);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const data = useLiveQuery(() => loadCalendar(db, start, today), [start, today]);
  if (editing) return <DailyEntry initial={editing.entry ?? newEntry(editing.date)} planned={editing.info.training}
    close={msg => { setEditing(null); setMessage(msg); window.scrollTo(0, 0); }} />;
  if (!data || data.start !== start || data.today !== today) return <Loading />;
  const day = data.days.find(d => d.date === date)!;
  const s = data.summary;
  const change = (next: string) => {
    setWater(false); setMessage(''); setError(''); setDraft(null);
    navigate(next === today ? '/week' : to('/week', { day: next }), { replace: true });
  };
  const run = async () => {
    if (busy) return;
    setBusy(true); setMessage(''); setError('');
    try {
      if (draft) {
        await acceptMenu(db, draft, todayLocalISODate());
        setDraft(null);
        setMessage('Menú actualizado. Las existencias se mantienen hasta que confirmes el registro.');
      } else setDraft(await previewMenu(db, start, today));
      window.scrollTo(0, 0);
    } catch (e) { setDraft(null); setError(describeError(e)); }
    finally { setBusy(false); }
  };
  if (draft) return <Page title="Propuesta de menú">
    <Card title="Revisar cambios" subtitle={formatShortDate(start) + ' – ' + formatShortDate(data.end)}>
      <MenuChanges draft={draft} />
      {!!draft.changes.length && <Button label="Guardar propuesta" loading={busy} onClick={() => void run()} />}
      <Button label="Volver sin guardar" disabled={busy} variant="secondary" onClick={() => { setDraft(null); window.scrollTo(0, 0); }} />
    </Card>
  </Page>;
  return <Page title="Mi semana">
    {message && <Notice tone="success" text={message} />}
    {error && <Notice tone="error" text={error} />}
    {data.issue && <Notice tone="warn" text={issues[data.issue]} />}
    <Card tone="accent">
      <div className="flex items-center justify-between text-ink">
        <button className="p-2" aria-label="Semana anterior" disabled={busy || start <= '1900-01-01'} onClick={() => change(addDays(date, -7))}><Icon name="back" /></button>
        <div className="text-center">
          <strong className="block text-sm">{formatShortDate(start)} – {formatShortDate(data.end)} · {data.end.slice(0, 4)}</strong>
          <button className="text-xs font-semibold text-accent" disabled={busy} onClick={() => change(today)}>Volver a hoy</button>
        </div>
        <button className="p-2" aria-label="Semana siguiente" disabled={busy || addDays(date, 7) >= '9999'} onClick={() => change(addDays(date, 7))}><Icon name="forward" /></button>
      </div>
      <div className="grid grid-cols-7 gap-1">{data.days.map(d =>
        <button key={d.date} type="button" disabled={busy} aria-label={formatLongDate(d.date) + ' · ' + d.info.title}
          aria-pressed={d.date === date} onClick={() => change(d.date)}
          className={'flex flex-col items-center gap-1 rounded-xl py-2 text-xs ' + (d.date === date ? 'bg-accent text-accent-ink' : 'bg-elevated text-ink')}>
          <span className="capitalize">{formatLongDate(d.date).slice(0, 2)}</span>
          <strong className="text-base">{Number(d.date.slice(-2))}</strong>
          <span aria-hidden className="flex gap-1">
            <span className={'h-1.5 w-1.5 rounded-full ' + (d.info.training ? 'bg-violet' : 'bg-transparent')} />
            <span className={'h-1.5 w-1.5 rounded-full ' + (d.meals.some(m => m.name || m.recorded) ? 'bg-sky' : 'bg-transparent')} />
          </span>
        </button>)}</div>
      <div className="flex flex-wrap justify-center gap-x-3 text-xs text-muted"><span><span className="text-violet">●</span> Actividad</span><span><span className="text-sky">●</span> Comidas</span></div>
      <p className="text-xs text-muted">Los puntos incluyen planes y registros. Selecciona el día para distinguirlos.</p>
    </Card>
    <Card title={formatLongDate(date)} tone="violet">
      <div>
        <h2 className="break-words text-xl font-bold text-ink">{day.info.title}</h2>
        <p className="text-xs text-violet">{day.info.actual ? 'Registro · ' + day.info.source : day.info.plan ? 'Previsto · ' + day.info.source : date > today ? 'Sin plan de actividad' : 'Sin actividad anotada'}
          {day.info.actual && minutesOf(day) != null ? ' · ' + displayValue('duration', minutesOf(day)) : ''}</p>
        {day.info.actual && day.info.plan && <p className="text-xs text-muted">Plan semanal · {day.info.plan}</p>}
        {date <= today && !!day.kage?.sessions && <p className="mt-2 text-xs leading-5 text-muted">
          KAGE · {quantity(day.kage.sets, 'serie')} · {quantity(day.kage.rounds, 'asalto')} · {day.kage.rope} s de cuerda
        </p>}
      </div>
      {date <= today && <>
        <div className="grid grid-cols-2 gap-2">{(['sleep', 'water', 'energy', 'recovery'] as const).map(m =>
          <div key={m} className="rounded-xl bg-elevated p-2.5">
            <span className="block text-xs text-muted">{labels[m]}</span>
            <strong className="text-base text-ink">{displayValue(m, metricValue(day, m))}</strong>
          </div>)}</div>
        <Button label={day.entry ? 'Editar bienestar' : 'Registrar bienestar'} variant="secondary" onClick={() => {
          setMessage(''); setError(''); setEditing(day); window.scrollTo(0, 0);
        }} />
        {date === today && <Button compact label={water ? 'Cerrar agua' : 'Registrar agua'} variant="ghost" onClick={() => setWater(!water)} />}
      </>}
    </Card>
    {date === today && water && <WaterCard key={date} today={today} />}
    <Card title="Comidas del día">
      {day.meals.map(m => <div key={m.type} className="border-b border-line pb-2 last:border-0">
        <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
          <strong className="text-muted">{MEAL_TYPE_LABELS[m.type]}</strong>
          <span className={m.recorded ? 'text-accent' : 'text-sky'}>{m.fromMenu ? 'Desde el menú' : m.recorded ? 'En el diario' : m.name ? 'Previsto' : '—'}</span>
        </div>
        {m.items.length > 0 && <p className="mt-1 break-words text-sm text-ink">{m.items.join(' · ')}</p>}
        {m.name && <p className={m.recorded ? 'mt-1 break-words text-xs text-muted' : 'mt-1 break-words text-sm text-ink'}>
          {m.recorded && 'Plan · '}{m.name}
        </p>}
      </div>)}
      {date <= today && <Button label="Ver diario del día" icon="journal" variant="secondary" onClick={() => navigate(to('/journal', { day: date }))} />}
      {date === today && <Button label="Anotar comida" variant="ghost" compact onClick={() => navigate('/food/search')} />}
      <Button variant="secondary" label="Abrir menú del día" onClick={() => navigate('/planner?day=' + date)} />
      {data.end >= today && <Button label="Proponer menú semanal" loading={busy} onClick={() => void run()} />}
    </Card>
    <Button label={data.linked ? 'Gestionar RXN–KAGE' : 'Conectar RXN–KAGE'} variant="secondary" icon="dumbbell" onClick={() => navigate('/kage')} />
    <Card title="Resumen semanal" subtitle={s ? 'Registros hasta el ' + formatShortDate(s.end) : 'Semana futura'}>
      {s && <p className="text-sm text-ink">{quantity(s.training, 'día')} de actividad · {s.timed ? timeLabel(s.minutes) : 'Sin duración'} · {quantity(s.rest, 'día')} de descanso</p>}
      <p className="text-sm text-muted">{quantity(data.menuCount, 'plato previsto', 'platos previstos')} · {quantity(data.loggedMenu, 'horario registrado', 'horarios registrados')} desde el menú</p>
      {s && <p className="text-sm text-muted">Comidas anotadas · {quantity(s.totalMeals, 'horario')}. Cada horario cuenta una vez aunque tenga varios ingredientes.</p>}
    </Card>
    <WeekReport key={start} data={data} />
  </Page>;
}
