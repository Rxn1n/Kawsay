import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';

import { Icon, type IconName } from '../components/Icon';
import { Button, Card, Loading, Notice, Page, confirmAction } from '../components/ui';
import { todayLocalISODate } from '../core/dateUtils';
import { db } from '../db/db';
import type { BodyAssessment } from '../db/models';
import { deleteAssessment, getActiveAssessment, listAssessments } from '../db/repositories';
import { METHOD_LABELS } from '../features/body/labels';
import { formatNumber, formatShortDate } from '../lib/format';
import { navigate } from '../router';
import { getCombinedSuggestion, saveCombinedEstimate } from '../services/bodyService';
import { loadPlanContext, recalculatePlan } from '../services/planService';

const ACTIONS: { path: string; title: string; description: string; icon: IconName }[] = [
  { path: '/body/photo', title: 'Analizar una foto', description: 'MediaPipe mide tu silueta en el teléfono.', icon: 'camera' },
  { path: '/body/manual?mode=tape', title: 'Medidas con cinta', description: 'Fórmula de la Marina de EE. UU. (la más fiable sin equipos).', icon: 'resize' },
  { path: '/body/manual?mode=visual', title: 'Comparar siluetas', description: 'Elige el rango que más se parece a ti.', icon: 'body' },
  { path: '/body/manual?mode=known', title: 'Ya conozco mi %', description: 'Báscula, plicómetro, DEXA…', icon: 'chart' },
];

export function Body() {
  const today = todayLocalISODate();
  const [savingCombined, setSavingCombined] = useState(false);
  const data = useLiveQuery(async () => {
    const ctx = await loadPlanContext(db, today);
    const [active, history, combined] = await Promise.all([
      getActiveAssessment(db),
      listAssessments(db, 20),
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

  const remove = async (a: BodyAssessment) => {
    if (!confirmAction(`¿Eliminar la evaluación del ${formatShortDate(a.date)} (${formatNumber(a.bodyFatPct, 1)} %)?`)) return;
    await deleteAssessment(db, a.id);
    await recalculatePlan(db, today);
  };

  const useCombined = async () => {
    setSavingCombined(true);
    try {
      await saveCombinedEstimate(db, today, ctx.profile.sex);
    } finally {
      setSavingCombined(false);
    }
  };

  return (
    <Page withTabBar>
      <h1 className="pt-2 text-2xl font-bold text-ink">Cuerpo</h1>

      <Card title="Composición actual">
        {active ? (
          <>
            <div className="flex items-end gap-2">
              <span className="text-4xl font-bold text-accent">{formatNumber(ctx.bodyFatPct ?? active.bodyFatPct, 1)} %</span>
              <span className="pb-1.5 text-sm text-muted">grasa · rango {formatNumber(active.lowPct, 1)}–{formatNumber(active.highPct, 1)} %</span>
            </div>
            <p className="text-sm text-ink">
              Masa magra {formatNumber(active.leanMassKg, 1)} kg · Masa grasa {formatNumber(active.fatMassKg, 1)} kg
            </p>
            <p className="text-xs text-muted">
              {METHOD_LABELS[active.method]} · {formatShortDate(active.date)} · peso {formatNumber(active.weightKg, 1)} kg
            </p>
            {ctx.bodyFatPct !== null && Math.abs(ctx.bodyFatPct - active.bodyFatPct) >= 0.5 ? (
              <p className="text-xs text-muted">Ajustado a tu peso actual ({formatNumber(ctx.weightKg, 1)} kg) suponiendo masa magra constante.</p>
            ) : null}
          </>
        ) : (
          <Notice text="Aún no tienes una evaluación. Con tu % de grasa calculamos tu masa magra y un gasto energético más preciso (Katch-McArdle)." />
        )}
      </Card>

      {combined ? (
        <Card title="Combinar métodos">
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

      <Card title="Nueva evaluación">
        {ACTIONS.map((a) => (
          <button key={a.path} type="button" onClick={() => navigate(a.path)} className="tap flex items-center gap-3 rounded-xl bg-elevated p-3 text-left active:opacity-80">
            <Icon name={a.icon} className="text-accent" />
            <span className="flex flex-1 flex-col">
              <span className="text-base font-semibold text-ink">{a.title}</span>
              <span className="text-xs text-muted">{a.description}</span>
            </span>
            <Icon name="forward" size={18} className="text-muted" />
          </button>
        ))}
      </Card>

      {history.length > 0 ? (
        <Card title="Historial">
          {history.map((a) => (
            <div key={a.id} className="flex items-center gap-3 py-1">
              <div className="flex-1">
                <p className="text-sm text-ink">
                  {formatShortDate(a.date)} · {METHOD_LABELS[a.method]}
                  {a.isActive ? ' · activa' : ''}
                </p>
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
        </Card>
      ) : null}
    </Page>
  );
}
