import { DayChart } from '../../components/DayChart';
import { Card } from '../../components/ui';
import { formatShortDate } from '../../lib/format';
import { labels, metrics, metricValue, type ProgressData, type Metric } from '../../services/progress';
import { comparison, counted, displayValue } from './report';

const tones: Record<Metric, string> = {
  duration: 'bg-accent', water: 'bg-sky', sleep: 'bg-violet', energy: 'bg-sun', recovery: 'bg-accent', meals: 'bg-coral',
};

export function TrendPanel({ data, selected, choose, metric, setMetric }: {
  metric: Metric; setMetric: (value: Metric) => void;
  data: ProgressData; selected: string; choose: (date: string) => void;
}) {
  const { current, previous } = data;
  const stats = current.stats[metric];
  const prior = previous.stats[metric];
  const diff = comparison(data, metric);
  return <Card tone="accent">
    <div className="flex items-center justify-between gap-2">
      <span className="text-sm font-semibold text-ink">Promedio diario</span>
      <select aria-label="Indicador" className="max-w-[58%] rounded-xl bg-elevated p-2 text-sm text-ink"
        value={metric} onChange={e => setMetric(e.target.value as Metric)}>
        {metrics.map(m => <option key={m} value={m}>{labels[m]}</option>)}
      </select>
    </div>
    <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1" aria-live="polite">
      <strong className="text-3xl text-ink tabular-nums">{displayValue(metric, stats.value)}</strong>
      <span className="text-xs text-muted">{counted(stats.count)} con datos</span>
    </div>
    <DayChart points={current.days.map(d => ({ date: d.date, value: metricValue(d, metric) }))}
      selected={selected} choose={choose} label={'Valores diarios de ' + labels[metric]}
      ceiling={metric === 'energy' || metric === 'recovery' ? 5 : metric === 'meals' ? 4 : undefined}
      format={value => displayValue(metric, value)} tone={tones[metric]} />
    <div className="border-t border-line pt-3 text-xs leading-5 text-muted">
      <p>Anterior · {formatShortDate(previous.start)} – {formatShortDate(previous.end)} · {prior.count
        ? displayValue(metric, prior.value) + ' (' + counted(prior.count) + ')' : 'Sin datos'}</p>
      <p className="text-ink">{diff ?? 'Faltan datos para comparar los dos periodos.'}</p>
      <p>{metric === 'duration' && 'Tiempo de actividad registrado, incluidas las pausas de la sesión. '}{metric === 'meals' ? 'Cada tipo de comida cuenta una vez al día. ' : ''}La raya gris indica un día sin datos. El promedio lo omite.</p>
    </div>
  </Card>;
}
