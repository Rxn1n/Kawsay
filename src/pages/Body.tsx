import { useLiveQuery } from 'dexie-react-hooks';
import { useState } from 'react';

import { Icon, type IconName } from '../components/Icon';
import { Button, Card, Loading, Notice, Page, confirmAction } from '../components/ui';
import { CompositionCard, RecommendationCard } from '../features/body/BodyInsightsCards';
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
  { path: '/body/photo', title: 'Analizar una foto', description: 'La IA mide tu silueta en tu teléfono (±5 %).', icon: 'camera' },
  { path: '/body/manual?mode=tape', title: 'Medidas con cinta', description: 'Cuello y cintura: lo más preciso sin equipos (±3,5 %).', icon: 'resize' },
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
      <header className="pt-3">
        <p className="text-sm text-muted">Composición y recomendaciones</p>
        <h1 className="text-[26px] font-bold leading-tight text-ink">Tu cuerpo <span aria-hidden>💪</span></h1>
      </header>

      <CompositionCard ctx={ctx} active={active} />
      <RecommendationCard ctx={ctx} today={today} />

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

      {history.length > 0 ? (
        <Card title="Historial" emoji="🗂️">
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
