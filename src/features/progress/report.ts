import { activities, timeLabel } from '../../core/checkIn';
import { formatNumber } from '../../lib/format';
import { MEAL_TYPE_LABELS } from '../../lib/nutrition';
import { activityOf, labels, metrics, metricValue, type Metric, type ProgressData, type Summary } from '../../services/progress';

export function displayValue(m: Metric, value: number | null) {
  if (value === null) return '—';
  if (m === 'sleep' || m === 'duration') return value > 0 && value < 1 ? '<1 min' : timeLabel(value);
  if (m === 'water') return formatNumber(value) + ' ml';
  const n = formatNumber(value, Number.isInteger(value) ? 0 : 1);
  return m === 'meals' ? n : n + '/5';
}

export const counted = (n: number) => n + (n === 1 ? ' día' : ' días');

export function comparison(data: ProgressData, metric: Metric) {
  const a = data.current.stats[metric];
  const b = data.previous.stats[metric];
  if (a.value === null || b.value === null) return null;
  const scale = metric === 'sleep' || metric === 'duration' || metric === 'water' ? 1 : 10;
  const diff = (Math.round(a.value * scale) - Math.round(b.value * scale)) / scale;
  if (diff === 0) return 'Sin cambio en el promedio';
  const magnitude = Math.abs(diff);
  const text = metric === 'sleep' || metric === 'duration' || metric === 'water' ? displayValue(metric, magnitude) :
    formatNumber(magnitude, 1) + (metric === 'meals' ? ' comidas/día' : ' puntos');
  return (diff > 0 ? '+' : '−') + text;
}

export function highlights(s: Summary) {
  const lines: string[] = [];
  if (s.training || s.rest) {
    lines.push('Marcaste ' + counted(s.training) + ' de entrenamiento y ' + counted(s.rest) + ' de descanso.');
  }
  if (s.timed) lines.push('Tiempo de actividad anotado en ' + counted(s.timed) + ' · ' + timeLabel(s.minutes) + '.');
  if (s.planned) lines.push('Entrenamiento registrado en ' + s.plannedAndTrained + ' de ' + counted(s.planned) +
    (s.planned === 1 ? ' previsto en el menú.' : ' previstos en el menú.'));
  if (s.energyTraining.count >= 2 && s.energyRest.count >= 2) {
    lines.push('Energía media en días de entrenamiento ' + displayValue('energy', s.energyTraining.value) +
      ' (' + counted(s.energyTraining.count) + ') y en descanso ' + displayValue('energy', s.energyRest.value) +
      ' (' + counted(s.energyRest.count) + ').');
  }
  const both = s.days.filter(d => d.slots.size && d.water !== null).length;
  if (both) lines.push('Anotaste tanto agua como comidas en ' + counted(both) + '.');
  if (!lines.length) {
    const withData = s.days.filter(d => d.entry || d.slots.size || d.water !== null).length;
    lines.push(withData ? 'Hay registros en ' + counted(withData) + ' de este periodo.' : 'Este periodo aún no tiene registros.');
  }
  return lines;
}

// Informe legible sin nombre, notas privadas, metas de peso ni identificadores internos.
export function kageSummary(s: Summary) {
  const k = s.kage;
  if (!k.days) return [];
  return [
    'RXN–KAGE · ' + counted(k.days) + ' · Sesiones ' + k.sessions + ' · ' + timeLabel(k.seconds / 60),
    'Series ' + k.sets + ' · Asaltos ' + k.rounds + ' · Cuerda ' + k.rope + ' s · Bloques parciales ' + k.partial,
    'Promedios en días con entrenamientos de KAGE',
    ...(['sleep', 'energy', 'recovery', 'water'] as const).map(m =>
      labels[m] + ' · ' + displayValue(m, k[m].value) + ' (' + counted(k[m].count) + ')'),
    'En el resumen general, la actividad manual tiene prioridad. Los tiempos no se suman dos veces.',
  ];
}

export function reportText(data: ProgressData) {
  const s = data.current;
  const p = data.previous;
  return [
    'KAWSAY · INFORME DE HÁBITOS Y ACTIVIDAD', s.start + ' — ' + s.end,
    'Periodo anterior · ' + p.start + ' — ' + p.end, '',
    ...highlights(s), '',
    'PROMEDIOS POR DÍA CON DATOS',
    ...metrics.map(m => {
      const a = s.stats[m];
      const b = p.stats[m];
      return labels[m] + ' · ' + displayValue(m, a.value) + ' (' + counted(a.count) + ') · antes ' +
        displayValue(m, b.value) + ' (' + counted(b.count) + ')';
    }),
    '', 'COMIDAS REGISTRADAS',
    ...s.mealDays.map(d => MEAL_TYPE_LABELS[d.type] + ' · ' + counted(d.count)),
    'Cada tipo de comida cuenta una vez al día aunque incluya varios ingredientes.',
    '', 'ACTIVIDAD', ...s.byActivity.map(a => a.label + ' · ' + counted(a.count)),
    '', ...kageSummary(s), '', 'DETALLE POR FECHA',
    'Fecha | Actividad | Duración | Sueño | Energía | Recuperación | Agua | Comidas',
    ...s.days.map(day => [
      day.date, activityOf(day) ? activities[activityOf(day)!] + (day.entry?.activity ? '' : ' (KAGE)') : '—',
      ...metrics.map(m => displayValue(m, metricValue(day, m))),
    ].join(' | ')),
    '', '— indica que falta el dato. Energía y recuperación son valoraciones personales del 1 al 5.',
    'Los promedios se calculan solo con los días registrados para cada indicador.',
    'Los días previstos en el menú se cuentan aparte de las actividades realizadas.',
    'Duración indica el tiempo registrado para la actividad. Puede incluir pausas.',
  ].join('\n');
}

export function downloadReport(data: ProgressData) {
  downloadText(reportText(data), 'Kawsay-informe-' + data.current.start + '-' + data.current.end + '.txt');
}

export function downloadText(text: string, filename: string) {
  const url = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' }));
  const a = document.createElement('a');
  a.download = filename;
  a.href = url;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
