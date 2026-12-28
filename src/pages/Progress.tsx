import { navigate, useRoute } from '../router';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';
import { Icon } from '../components/Icon';
import { Button, Card, Loading, Notice, Page, Pill } from '../components/ui';
import { activities, newEntry, timeLabel } from '../core/checkIn';
import { addDays, isValidISODate } from '../core/dateUtils';
import { useLocalDay } from '../lib/lifecycle';
import { db } from '../db/db';
import { DailyEntry } from '../features/progress/DailyEntry';
import { TrendPanel } from '../features/progress/TrendPanel';
import { displayValue, downloadReport, highlights, reportText } from '../features/progress/report';
import { formatLongDate, formatShortDate } from '../lib/format';
import { MEAL_TYPES, MEAL_TYPE_LABELS } from '../lib/nutrition';
import { activityOf, labels, loadProgress, metrics, metricValue, type Day, type Metric, type Period, type ProgressData } from '../services/progress';

function Report({ data }: { data: ProgressData }) {
  const [preview, setPreview] = useState(false);
  const [failed, setFailed] = useState(false);
  const s = data.current;
  return <>
    <Card title="Resumen del periodo" tone="sky">
      <ul className="flex flex-col gap-2 text-sm leading-5 text-ink">
        {highlights(s).map(text => <li key={text}>{text}</li>)}
      </ul>
      {!!s.byActivity.length && <div className="flex flex-wrap gap-2">{s.byActivity.map(a =>
        <Pill key={a.label} text={a.label + ' · ' + a.count} tone="sky" />)}</div>}
      <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-3 gap-y-2 border-t border-line pt-3 text-sm tabular-nums">
        <span className="text-xs text-muted">Promedios</span>
        <span className="text-right text-xs text-muted">Actual</span>
        <span className="text-right text-xs text-muted">Anterior</span>
        {metrics.map(m => <div key={m} className="contents">
          <span className="text-ink">{labels[m]}</span>
          <strong className="text-right text-ink">{displayValue(m, s.stats[m].value)}</strong>
          <span className="text-right text-muted">{displayValue(m, data.previous.stats[m].value)}</span>
        </div>)}
      </div>
      <p className="text-xs leading-5 text-muted">Los promedios usan solo los días con datos de cada indicador. Energía y recuperación reflejan cómo te sentiste.</p>
    </Card>
    {s.kage.days > 0 && <Card title="RXN–KAGE" tone="violet" subtitle="Días con sesiones registradas">
      <div className="grid grid-cols-3 gap-2">
        {[[s.kage.sessions, 'Sesiones'], [s.kage.sets, 'Series'], [s.kage.rounds, 'Asaltos']].map(([v, name]) =>
          <div key={name} className="rounded-xl bg-elevated py-2 text-center">
            <strong className="block text-lg text-ink">{v}</strong><span className="text-xs text-muted">{name}</span>
          </div>)}
      </div>
      <p className="text-sm text-ink">Tiempo · {timeLabel(s.kage.seconds / 60)} · Cuerda · {s.kage.rope} s</p>
      <p className="text-xs leading-5 text-muted">Promedios en días con actividad en KAGE. Cada indicador usa solo sus días con datos.</p>
      {(['recovery', 'energy', 'sleep', 'water'] as const).map(m =>
        <div key={m} className="flex items-center justify-between gap-2 text-sm text-ink">
          <span>{labels[m]}</span>
          <strong>{displayValue(m, s.kage[m].value)}</strong>
          <span className="text-xs text-muted">{s.kage[m].count} / {s.kage.days}</span>
        </div>)}
      <p className="text-xs text-muted">Estas cifras describen los registros de KAGE. En el resumen general tiene prioridad la actividad manual.</p>
    </Card>}
    <Card title="Hábitos de comida" subtitle="Días con cada tipo de comida">
      {s.mealDays.map(d => <div key={d.type} className="flex items-center gap-3 text-sm text-ink">
        <span className="w-20">{MEAL_TYPE_LABELS[d.type]}</span>
        <span className="h-2 flex-1 rounded-full bg-elevated"><span className="block h-full rounded-full bg-accent" style={{ width: d.count * 100 / s.days.length + '%' }} /></span>
        <span className="w-14 text-right tabular-nums">{d.count} / {s.days.length}</span>
      </div>)}
      <p className="text-xs leading-5 text-muted">Se agrupan los ingredientes de cada comida. Un día sin registro queda sin evaluar.</p>
    </Card>
    <Card title="Tu informe">
      <p className="text-sm text-muted">Incluye promedios y el detalle por fecha. Tus notas personales quedan fuera.</p>
      <Button label="Descargar informe TXT" icon="download" onClick={() => {
        try { downloadReport(data); }
        catch { setFailed(true); setPreview(true); }
      }} />
      {failed && <Notice tone="warn" text="No se pudo descargar. Puedes copiar el informe de abajo." />}
      <Button label={preview ? 'Cerrar vista previa' : 'Ver informe'} variant="secondary" compact onClick={() => setPreview(!preview)} />
      {preview && <textarea aria-label="Informe del periodo" className="w-full rounded-xl bg-elevated p-3 text-sm text-ink"
        readOnly rows={12} onFocus={e => e.target.select()} value={reportText(data)} />}
    </Card>
  </>;
}

function DayDetail({ day }: { day: Day }) {
  const e = day.entry;
  const activity = activityOf(day);
  return <Card>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h2 className="font-semibold text-ink first-letter:uppercase">{formatLongDate(day.date)}</h2>
      {day.planned && <Pill text="Entrenamiento previsto" tone="sky" />}
    </div>
    <div className="grid grid-cols-2 gap-2">
      {metrics.map(m => <div key={m} className="rounded-xl bg-elevated p-2.5">
        <p className="text-xs text-muted">{labels[m]}</p>
        <strong className="text-sm text-ink">{displayValue(m, metricValue(day, m))}</strong>
      </div>)}
      <div className="col-span-2 flex items-center justify-between rounded-xl bg-elevated p-2.5">
        <p className="text-xs text-muted">Actividad</p>
        <strong className="text-sm text-ink">{activity ? activities[activity] : '—'}</strong>
      </div>
    </div>
    {day.kage && <div className="rounded-2xl bg-violet/10 p-3 text-sm text-ink">
      <strong>RXN–KAGE · {activities[day.kage.activity]}</strong>
      {day.kage.sessions > 0 && <p className="mt-1 text-xs leading-5 text-muted">
        {timeLabel(day.kage.seconds / 60)} · Series {day.kage.sets} · Asaltos {day.kage.rounds} · Cuerda {day.kage.rope} s
        {day.kage.partial > 0 ? ' · Parciales ' + day.kage.partial : ''}
      </p>}
      {e?.activity && <p className="mt-1 text-xs">Se usa tu actividad manual en el resumen. Elige «Sin indicar» para usar KAGE.</p>}
    </div>}
    {!!day.slots.size && <p className="text-sm text-muted">{MEAL_TYPES.filter(t => day.slots.has(t)).map(t => MEAL_TYPE_LABELS[t]).join(' · ')}</p>}
    {e?.notes && <p className="whitespace-pre-wrap break-words text-sm text-ink">{e.notes}</p>}
  </Card>;
}

export default function Progress() {
  const today = useLocalDay();
  const requested = useRoute().query.get('day') ?? '';
  const initial = isValidISODate(requested) && requested >= '1900-01-01' && requested <= today ? requested : today;
  const [metric, setMetric] = useState<Metric>('sleep');
  const [period, setPeriod] = useState<Period>(7);
  const [end, setEnd] = useState(initial);
  const [date, setDate] = useState(initial);
  const [editing, setEditing] = useState<Day | null>(null);
  const [message, setMessage] = useState('');
  const data = useLiveQuery(() => loadProgress(db, end, period), [end, period]);
  if (editing) return <DailyEntry initial={editing.entry ?? newEntry(editing.date)} planned={editing.planned}
    close={msg => { setEditing(null); setMessage(msg); window.scrollTo(0, 0); }} />;
  if (!data || data.current.end !== end || data.current.days.length !== period) return <Loading />;
  const day = data.current.days.find(d => d.date === date) ?? data.current.days[period - 1]!;
  const choose = (next: string) => {
    if (!isValidISODate(next) || next > today || next < '1900-01-01') return;
    setMessage('');
    setDate(next);
    if (next < data.current.start || next > end) setEnd(next);
  };
  const shift = (d: string) => { setEnd(d); setDate(d); setMessage(''); };
  const edit = () => { setEditing(day); window.scrollTo(0, 0); };
  return <Page title="Mi progreso">
    <div className="flex gap-2 rounded-2xl bg-card p-1">
      {([7, 30] as const).map(n => <button type="button" key={n} aria-pressed={period === n}
        onClick={() => { setPeriod(n); if (date < addDays(end, 1 - n)) setDate(end); setMessage(''); }}
        className={'flex-1 rounded-xl py-2.5 text-sm font-semibold ' + (period === n ? 'bg-accent text-accent-ink' : 'text-muted')}>{n} días</button>)}
    </div>
    <div className="flex items-center justify-between">
      <button aria-label="Periodo anterior" className="p-2 text-ink" disabled={addDays(end, -period) < '1900-01-01'} onClick={() => shift(addDays(end, -period))}><Icon name="back" /></button>
      <strong className="text-base text-ink">{formatShortDate(data.current.start)} – {formatShortDate(end)} · {end.slice(0, 4)}</strong>
      <button aria-label="Periodo siguiente" className="p-2 text-ink disabled:opacity-30" disabled={end >= today}
        onClick={() => shift(addDays(end, period) > today ? today : addDays(end, period))}><Icon name="forward" /></button>
    </div>
    {message && <div role="status"><Notice tone="success" text={message} /></div>}
    <div className="flex items-center justify-between gap-2">
      <input type="date" aria-label="Fecha del registro" min="1900-01-01" max={today} value={day.date}
        className="min-w-0 flex-1 rounded-xl bg-elevated p-2.5 text-base text-ink" onChange={e => choose(e.target.value)} />
      <Button label="Hoy" compact variant="secondary" onClick={() => shift(today)} />
    </div>
    <Button label={day.entry ? 'Editar registro' : 'Registrar bienestar'} icon={day.entry ? 'edit' : 'plus'} onClick={edit} />
    <button className="flex items-center justify-between rounded-2xl bg-violet/10 px-4 py-3 text-sm font-semibold text-violet" onClick={() => navigate('/kage')}>
      <Icon name="dumbbell" size={18} /> Calendario RXN–KAGE <Icon name="forward" size={16} />
    </button>
    <Button label="Mi semana · Calendario e informe" variant="secondary" onClick={() => navigate('/week?day=' + day.date)} />
    <TrendPanel data={data} selected={day.date} choose={choose} metric={metric} setMetric={setMetric} />
    <DayDetail day={day} />
    <Report data={data} />
  </Page>;
}
