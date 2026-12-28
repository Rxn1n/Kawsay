import { useState } from 'react';
import { Button, Card, Notice } from '../../components/ui';
import { timeLabel } from '../../core/checkIn';
import { formatShortDate } from '../../lib/format';
import { labels, minutesOf, type Metric } from '../../services/progress';
import type { CalendarData } from '../../services/weekView';
import { displayValue, downloadText } from './report';

export const quantity = (count: number, singular: string, plural = singular + 's') =>
  count + ' ' + (count === 1 ? singular : plural);

type Stat = { count: number; value: number | null };
function stat(metric: Metric, s: Stat) {
  return s.count ? displayValue(metric, s.value) + ' (' + s.count + ')' : '—';
}

// Solo etiquetas internas y datos agregados. Nunca exportar notas, nombres de recetas o identificadores.
export function weekText(data: CalendarData) {
  const { start, end, today, summary: s, comparison: c } = data;
  const lines = ['KAWSAY · MI SEMANA', start + ' — ' + end,
    'Corte de registros · ' + (today < end ? today : end),
    'Platos en el menú semanal · ' + data.menuCount, 'Horarios registrados desde el menú · ' + data.loggedMenu];
  if (s) {
    lines.push('Días con entrenamiento · ' + s.training, 'Días con descanso registrado · ' + s.rest,
      'Días sin actividad indicada · ' + c.unknown,
      'Duración registrada · ' + (s.timed ? timeLabel(s.minutes) : '—'),
      'Horarios de comida anotados · ' + s.totalMeals,
      'Agua registrada · ' + displayValue('water', s.stats.water.count ? s.days.reduce((sum, d) => sum + (d.water ?? 0), 0) : null));
    if (s.kage.days) lines.push('', 'RXN–KAGE · DATOS DE ORIGEN',
      'Sesiones ' + s.kage.sessions + ' · Series ' + s.kage.sets + ' · Asaltos ' + s.kage.rounds + ' · Cuerda ' + s.kage.rope + ' s',
      'Bloques parciales · ' + s.kage.partial);
    lines.push('', 'PROMEDIOS · DÍAS CON DATO ENTRE PARÉNTESIS',
      'Indicador | Semana | Entrenamiento | Descanso',
      ...c.rows.map(r => [labels[r.metric], stat(r.metric, s.stats[r.metric]), stat(r.metric, r.active), stat(r.metric, r.rest)].join(' | ')));
  }
  lines.push('', 'CALENDARIO', 'Fecha | Actividad o plan | Fuente | Duración | Sueño | Agua | Energía | Recuperación | Horarios anotados | Menú');
  for (const d of data.days) {
    const actual = d.date <= today;
    const title = d.info.actual ? d.info.title : d.info.plan ? 'Previsto · ' + d.info.plan : '—';
    const values = actual ? [
      displayValue('duration', minutesOf(d)), displayValue('sleep', d.entry?.sleep_min ?? null),
      displayValue('water', d.water), displayValue('energy', d.entry?.energy ?? null),
      displayValue('recovery', d.entry?.recovery ?? null), d.slots.size || '—',
    ] : Array(6).fill('—');
    lines.push([d.date, title, d.info.source || '—', ...values, d.meals.filter(m => m.name).length].join(' | '));
  }
  return [...lines, '', 'La actividad manual tiene prioridad. El resumen de KAGE se muestra por separado.',
    'Un horario de comida cuenta una vez aunque tenga varios ingredientes. Menú indica platos previstos.',
    '— indica que falta el dato. Energía y recuperación usan una escala personal del 1 al 5.',
    'Los días sin actividad indicada no se clasifican como descanso. Los planes futuros no cuentan como actividad realizada.'].join('\n');
}

export function WeekReport({ data }: { data: CalendarData }) {
  const [open, setOpen] = useState(false);
  const [failed, setFailed] = useState(false);
  const { comparison, summary: s } = data;
  if (!s) return null;
  const k = s.kage;
  return <>
    <Card title="Entrenamiento y descanso" subtitle="Promedios de los días con registros">
      <div className="grid grid-cols-[1fr_auto_auto] items-center gap-x-2 gap-y-3 text-xs tabular-nums text-ink">
        <span className="text-muted">Indicador</span>
        <strong className="text-right text-accent">Actividad · {comparison.active}</strong>
        <strong className="text-right text-violet">Descanso · {comparison.rest}</strong>
        {comparison.rows.map(r => <div key={r.metric} className="contents">
          <span>{labels[r.metric]}</span>
          <span className="text-right">{stat(r.metric, r.active)}</span>
          <span className="text-right">{stat(r.metric, r.rest)}</span>
        </div>)}
      </div>
      <p className="text-xs leading-5 text-muted">Entre paréntesis aparece cuántos días tienen ese dato. Se excluyen de la comparación los días sin actividad indicada ({comparison.unknown}).</p>
      {!!k.days && <div className="rounded-2xl bg-violet/10 p-3 text-sm text-ink">
        <strong className="text-violet">RXN–KAGE · {quantity(k.sessions, 'sesión', 'sesiones')}</strong>
        <p className="mt-1">{quantity(k.sets, 'serie')} · {quantity(k.rounds, 'asalto')} · {k.rope} s de cuerda</p>
        <p className="mt-1 text-xs text-muted">Si también anotaste actividad manual, esa es la que cuenta en la comparación y el tiempo semanal.</p>
      </div>}
    </Card>
    <Card title="Informe semanal" subtitle={formatShortDate(data.start) + ' – ' + formatShortDate(data.end)}>
      <p className="text-sm text-muted">Incluye el calendario y los promedios. Omite las notas privadas y los nombres de platos.</p>
      <Button label="Descargar semana TXT" icon="download" onClick={() => {
        try { downloadText(weekText(data), 'Kawsay-semana-' + data.start + '.txt'); }
        catch { setFailed(true); setOpen(true); }
      }} />
      <Button label={open ? 'Ocultar informe' : 'Leer informe semanal'} variant="secondary" onClick={() => setOpen(!open)} />
      {failed && <Notice text="Puedes copiar el informe desde el cuadro de texto." />}
      {open && <textarea aria-label="Informe semanal" readOnly rows={13} value={weekText(data)}
        className="w-full rounded-2xl bg-elevated p-3 text-sm text-ink" onFocus={e => e.target.select()} />}
    </Card>
  </>;
}
