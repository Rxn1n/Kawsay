import { useState } from 'react';
import { Card } from '../../components/ui';
import { diffInDays } from '../../core/dateUtils';
import { formatNumber, formatShortDate } from '../../lib/format';
import { methodOf, methods, metrics, trend, type Method, type Metric, type Reading } from './trend';

export function MeasurementChart({ rows, today }: { rows: Reading[]; today: string }) {
  const [metric, setMetric] = useState<Metric>('waistCm');
  const [selection, setSelection] = useState<Method | null>(null);
  const [days, setDays] = useState(90);
  const available = [...new Set(rows.map(methodOf).filter((m): m is Method => m !== null))];
  const method = selection && available.includes(selection) ? selection : available[0];
  if (!method) return null;
  const points = trend(rows, today, days, method, metric);
  const first = points[0];
  const last = points.at(-1);
  const low = Math.floor(points.reduce((min, p) => Math.min(min, p.value), Infinity)) - 2;
  const high = Math.ceil(points.reduce((max, p) => Math.max(max, p.value), 0)) + 2;
  const span = first && last ? diffInDays(first.date, last.date) : 0;
  const coords = points.map(p => ({
    ...p, x: first && span ? 42 + 262 * diffInDays(first.date, p.date) / span : 173,
    y: 12 + 82 * (high - p.value) / (high - low),
  }));
  const field = 'min-w-0 rounded-xl bg-elevated p-2.5 text-sm text-ink';
  return (
    <Card title="Medidas en el tiempo" subtitle="Último registro de cada día con el método elegido">
      <select aria-label="Método de medición" className={field} value={method} onChange={e => setSelection(e.target.value as Method)}>
        {available.map(m => <option value={m} key={m}>{methods[m]}</option>)}
      </select>
      <div className="grid grid-cols-2 gap-2">
        <select aria-label="Medida" className={field} value={metric} onChange={e => setMetric(e.target.value as Metric)}>
          {Object.entries(metrics).map(([k, v]) => <option value={k} key={k}>{v}</option>)}
        </select>
        <select aria-label="Periodo" className={field} value={days} onChange={e => setDays(Number(e.target.value))}>
          <option value={30}>30 días</option><option value={90}>90 días</option><option value={0}>Todo</option>
        </select>
      </div>
      {first && last ? <>
        <p className="text-sm text-muted" aria-live="polite">
          {formatShortDate(last.date)} · <strong className="text-ink">{formatNumber(last.value, 1)} cm</strong>
        </p>
        {points.length === 1 ? <p className="text-xs text-muted">La gráfica aparecerá al registrar otro día con este método.</p> : <>
          <svg viewBox="0 0 316 110" className="w-full text-accent" role="img" aria-label={metrics[metric] + ' en centímetros. Valores disponibles debajo.'}>
            {[high, (low + high) / 2, low].map((v, i) => <g key={i} className="text-muted">
              <text x="33" y={16 + i * 41} textAnchor="end" fontSize="11" fill="currentColor">{formatNumber(v, v % 1 ? 1 : 0)}</text>
              <path d={'M42 ' + (12 + i * 41) + 'h262'} stroke="currentColor" opacity=".25" strokeDasharray="3 3" />
            </g>)}
            <polyline points={coords.map(p => [p.x, p.y].join(',')).join(' ')} fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
            {coords.map(p => <circle key={p.id} cx={p.x} cy={p.y} r={coords.length > 40 ? 1.6 : 3.5} fill="currentColor" />)}
          </svg>
          <div className="flex justify-between text-xs text-muted"><span>{first.date}</span><span>{last.date}</span></div>
          <details className="text-sm text-ink">
            <summary className="cursor-pointer py-2 text-accent">Ver valores por fecha ({points.length})</summary>
            <ul className="max-h-44 overflow-y-auto">{points.map(p =>
              <li key={p.id} className="flex justify-between py-1"><span>{p.date}</span><span>{formatNumber(p.value, 1)} cm</span></li>)}</ul>
          </details>
        </>}
      </> : <p className="text-sm text-muted">Sin datos para esta combinación. Prueba otro periodo, medida o método.</p>}
    </Card>
  );
}
