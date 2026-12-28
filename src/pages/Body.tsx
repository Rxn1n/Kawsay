import { MeasurementChart } from '../features/body/MeasurementChart';
import { methodOf, methods } from '../features/body/trend';
import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';

import { Icon, type IconName } from '../components/Icon';
import { Button, Card, Loading, Notice, Page, confirmAction } from '../components/ui';
import { CompositionCard, RecommendationCard } from '../features/body/BodyInsightsCards';
import { useLocalDay } from '../lib/lifecycle';
import { db } from '../db/db';
import type { BodyAssessment } from '../db/models';
import { getActiveAssessment, listAssessments } from '../db/repositories';
import { METHOD_LABELS } from '../features/body/labels';
import { formatNumber, formatShortDate } from '../lib/format';
import { navigate } from '../router';
import { getCombinedSuggestion, saveCombinedEstimate, updateAssessment } from '../services/bodyService';
import { describeError } from '../db/resilience';
import { loadPlanContext } from '../services/planService';

const ACTIONS: { path: string; title: string; description: string; icon: IconName }[] = [
  { path: '/body/photo', title: 'Escáner corporal', description: 'Foto frontal y perfil opcional. Las imágenes se procesan en el teléfono y se descartan.', icon: 'camera' },
  { path: '/body/manual?mode=tape', title: 'Medidas con cinta', description: 'Registra medidas de hoy o de una fecha anterior.', icon: 'resize' },
  { path: '/body/manual?mode=visual', title: 'Comparar siluetas', description: 'Elige el rango que más se parece a ti.', icon: 'body' },
  { path: '/body/manual?mode=known', title: 'Ya conozco mi %', description: 'Báscula, plicómetro, DEXA…', icon: 'chart' },
];

export function Body() {
  const today = useLocalDay();
  const [method, setMethod] = useState('');
  const [date, setDate] = useState('');
  const [limit, setLimit] = useState(10);
  const [message, setMessage] = useState('');
  const [savingCombined, setSavingCombined] = useState(false);
  const data = useLiveQuery(async () => {
    const ctx = await loadPlanContext(db, today);
    const [active, history, combined] = await Promise.all([
      getActiveAssessment(db),
      listAssessments(db, Infinity),
      ctx ? getCombinedSuggestion(db, today, ctx.profile.sex) : Promise.resolve(null),
    ]);
    return { ctx, active, history, combined };
  }, [today]);

  if (!data) return <Loading />;
  const { ctx, active, history, combined } = data;
  if (!ctx) {
    return (
      <Page withTabBar>
        <Notice tone="error" text="Completa tu perfil primero." />
      </Page>
    );
  }

  const filtered = history.filter(row => (!method || row.method === method) && (!date || row.date === date));
  const remove = async (a: BodyAssessment) => {
    if (!confirmAction(`¿Eliminar la evaluación del ${formatShortDate(a.date)} (${formatNumber(a.bodyFatPct, 1)} %)?`)) return;
    await changeRecord(a.id, 'delete');
  };

  const changeRecord = async (id: number, action: 'delete' | 'activate') => {
    setMessage('');
    try { await updateAssessment(db, id, action, today); }
    catch (e) { setMessage(describeError(e)); }
  };

  const useCombined = async () => {
    setSavingCombined(true);
    try {
      await saveCombinedEstimate(db, today, ctx.profile.sex);
    } catch (e) {
      setMessage(describeError(e));
    } finally {
      setSavingCombined(false);
    }
  };

  return (
    <Page withTabBar>
      <header className="pt-3">
        <p className="text-sm text-muted">Evaluaciones e historial</p>
        <h1 className="text-[26px] font-bold leading-tight text-ink">Tu cuerpo <span aria-hidden>💪</span></h1>
      </header>

      {message && <Notice tone="error" text={message} />}
      {ctx.age >= 18 ? <CompositionCard ctx={ctx} active={active} /> :
        <Notice text="Las estimaciones de composición son orientativas. El historial es privado y puedes guardar varias evaluaciones sin cambiar tu meta deportiva." />}
      {ctx.age >= 18 && <RecommendationCard ctx={ctx} today={today} />}

      {combined ? (
        <Card title="Combinar métodos" emoji="🧮">
          <p className="text-sm leading-5 text-ink">
            Tienes {combined.basedOn.length} métodos distintos en las últimas 2 semanas. Combinados (pesando más el más preciso) dan{' '}
            <span className="font-bold">{formatNumber(combined.estimate.bodyFatPct, 1)} %</span> (rango {formatNumber(combined.estimate.lowPct, 1)}–
            {formatNumber(combined.estimate.highPct, 1)} %).
          </p>
          <p className="text-xs text-muted">{combined.basedOn.map((a) => METHOD_LABELS[a.method]).join(' + ')}</p>
          {active?.method === 'combined' && active.date === today ? null : (
            <Button label="Usar la combinación" variant="secondary" loading={savingCombined} onClick={() => void useCombined()} />
          )}
        </Card>
      ) : null}

      <Card title={active ? 'Nueva evaluación' : 'Mide tu composición'} emoji="📏" subtitle="Elige el método que prefieras">
        {ACTIONS.map((a) => (
          <button key={a.path} type="button" onClick={() => navigate(a.path)} className="tap flex items-center gap-3 rounded-2xl bg-elevated/80 p-3 text-left transition-transform active:scale-[0.98]">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-accent/15 text-accent"><Icon name={a.icon} /></span>
            <span className="flex flex-1 flex-col">
              <span className="text-base font-semibold text-ink">{a.title}</span>
              <span className="text-xs text-muted">{a.description}</span>
            </span>
            <Icon name="forward" size={18} className="text-muted" />
          </button>
        ))}
      </Card>

      <MeasurementChart rows={history} today={today} />
      {history.length > 0 ? (
        <Card title="Historial" emoji="🗂️">
          <label className="text-sm text-muted">Método de registro
            <select className="mt-1 block w-full rounded-xl bg-elevated p-3 text-ink" value={method}
              onChange={e => { setMethod(e.target.value); setLimit(10); }}>
              <option value="">Todos los métodos</option>
              {Object.entries(METHOD_LABELS).map(([id, label]) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <label className="text-sm text-muted">Fecha del registro
            <input type="date" className="mt-1 block w-full min-w-0 rounded-xl bg-elevated p-3 text-ink" max={today}
              value={date} onChange={e => { setDate(e.target.value); setLimit(10); }} />
          </label>
          <div className="flex items-center justify-between gap-2 text-xs text-muted">
            <span role="status">{filtered.length} de {history.length} registros</span>
            {(method || date) && <button className="tap py-3 font-semibold text-accent" onClick={() => {
              setDate(''); setMethod(''); setLimit(10);
            }}>Limpiar filtros</button>}
          </div>
          {!filtered.length && <p className="text-sm text-muted">No hay registros para esta selección.</p>}
          {filtered.slice(0, limit).map((a) => (
            <div key={a.id} className="flex items-center gap-3 py-1">
              <div className="flex-1">
                <p className="text-sm text-ink">
                  {formatShortDate(a.date)} {a.date.slice(0, 4)} · {METHOD_LABELS[a.method]}
                  {a.isActive ? ' · activa' : ''}
                </p>
                {a.scan && <p className="text-xs text-muted">
                  {methods[methodOf(a)!]} · Encuadre aceptado
                </p>}
                {a.calibration && <p className="text-xs text-muted">
                  Ajuste guardado para {a.calibration.view === 'dual' ? 'dos vistas' : 'frontal'}
                </p>}
                {a.notes && <p className="break-words text-xs text-muted">{a.notes}</p>}
                {!a.isActive && <button type="button" className="tap py-2 text-xs font-semibold text-accent" onClick={() => void changeRecord(a.id, 'activate')}>Usar como referencia</button>}
                {a.waistCm ? (
                  <p className="text-xs text-muted">
                    Cuello {formatNumber(a.neckCm ?? 0, 1)} · Cintura {formatNumber(a.waistCm, 1)}
                    {a.hipCm ? ` · Cadera ${formatNumber(a.hipCm, 1)}` : ''} cm
                  </p>
                ) : null}
              </div>
              <span className="text-sm font-semibold text-ink">{formatNumber(a.bodyFatPct, 1)} %</span>
              <button type="button" onClick={() => void remove(a)} className="tap p-1 text-muted" aria-label="Eliminar evaluación">
                <Icon name="trash" size={18} />
              </button>
            </div>
          ))}
          {filtered.length > limit && <Button label="Ver más registros" variant="secondary" onClick={() => setLimit(limit + 10)} />}
        </Card>
      ) : null}
    </Page>
  );
}
