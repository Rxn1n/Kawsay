import { useState } from 'react';

import { Button, Card, Notice, NumberField, Stat } from '../../components/ui';
import { GOAL_LABELS } from '../../core/metabolism';
import type { ISODate } from '../../core/types';
import { db } from '../../db/db';
import { describeError, resilient } from '../../db/resilience';
import { formatKg, formatNumber, formatShortDate } from '../../lib/format';
import { parseDecimal } from '../../lib/nutrition';
import { ASSESSMENT_STALE_DAYS, logWeight, type PlanContext } from '../../services/planService';
import type { WeeklyCheck } from '../../services/weeklyRegulation';

// ───────────────────────────── Peso ─────────────────────────────

function Sparkline({ values }: { values: number[] }) {
  if (values.length < 2) return null;
  const W = 120;
  const H = 36;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(0.5, max - min);
  const pts = values.map((v, i) => `${(i / (values.length - 1)) * W},${H - 4 - ((v - min) / span) * (H - 8)}`);
  return (
    <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden>
      <polyline points={pts.join(' ')} fill="none" stroke="var(--color-sky)" strokeWidth={2.5} strokeLinecap="round" strokeLinejoin="round" />
      <circle cx={W} cy={Number(pts[pts.length - 1]!.split(',')[1])} r={3.5} fill="var(--color-sky)" />
    </svg>
  );
}

export function WeightCard({
  today,
  todayWeightKg,
  weekAvgKg,
  weekAvgDeltaKg,
  weights = [],
}: {
  today: ISODate;
  todayWeightKg: number | null;
  weekAvgKg: number | null;
  weekAvgDeltaKg: number | null;
  weights?: { date: ISODate; weightKg: number }[];
}) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(todayWeightKg === null);

  const save = async () => {
    const kg = parseDecimal(text);
    if (!(kg >= 30 && kg <= 350)) {
      setError('Introduce un peso entre 30 y 350 kg.');
      return;
    }
    setSaving(true);
    setError(null);
    try {
      await resilient(() => logWeight(db, today, kg, today));
      setText('');
      setOpen(false);
    } catch (e) {
      setError(describeError(e, 'No se pudo guardar el peso.'));
    } finally {
      setSaving(false);
    }
  };

  const delta =
    weekAvgDeltaKg !== null
      ? `${weekAvgDeltaKg > 0 ? '+' : weekAvgDeltaKg < 0 ? '−' : ''}${formatNumber(Math.abs(weekAvgDeltaKg), 2)} kg vs semana pasada`
      : undefined;

  return (
    <Card
      title="Peso"
      emoji="⚖️"
      subtitle={todayWeightKg === null ? 'Aún no te pesas hoy' : 'Registrado hoy'}
      right={
        todayWeightKg !== null && !open ? (
          <Button label="Corregir" variant="ghost" compact onClick={() => setOpen(true)} />
        ) : undefined
      }
    >
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Hoy" value={todayWeightKg !== null ? formatKg(todayWeightKg) : '—'} />
        <Stat label="Promedio 7 días" value={weekAvgKg !== null ? formatKg(weekAvgKg) : '—'} sub={delta} />
      </div>
      {weights.length >= 2 ? (
        <div className="flex items-center justify-between gap-3 rounded-2xl bg-elevated/60 px-3 py-2">
          <span className="text-xs text-muted">Últimos 14 días</span>
          <Sparkline values={weights.map((w) => w.weightKg)} />
        </div>
      ) : null}
      {open ? (
        <>
          <NumberField
            label={todayWeightKg !== null ? 'Corregir el peso de hoy' : 'Registrar el peso de hoy'}
            value={text}
            onChange={setText}
            suffix="kg"
            placeholder={todayWeightKg !== null ? formatNumber(todayWeightKg, 1) : '70,0'}
            onEnter={() => void save()}
            error={error}
          />
          <Button label="Guardar peso" variant="secondary" loading={saving} disabled={!text} onClick={() => void save()} />
        </>
      ) : null}
      {todayWeightKg === null ? (
        <Notice text="Pésate cada mañana en ayunas: la revisión semanal compara promedios, así que los días sueltos no importan." />
      ) : null}
    </Card>
  );
}

// ───────────────────────────── Revisión semanal ─────────────────────────────

export function WeeklyCheckCard({ weekly }: { weekly: WeeklyCheck | null }) {
  if (!weekly) return null;
  const { result, lastRecord, nextCheckInDays, autoAdjustEnabled } = weekly;
  if (!autoAdjustEnabled) {
    return (
      <Card title="Revisión semanal" emoji="🗓️">
        <Notice text="El ajuste automático está desactivado. Puedes activarlo en Ajustes." />
      </Card>
    );
  }
  if (result) {
    const tone = result.status === 'on_track' ? 'success' : result.status === 'below_range' || result.status === 'above_range' ? 'warn' : 'info';
    return (
      <Card title={result.adjusted ? 'Ajustamos tus calorías' : 'Revisión semanal'} emoji="🗓️">
        <Notice tone={tone} text={result.reason} />
      </Card>
    );
  }
  if (lastRecord) {
    return (
      <Card title="Revisión semanal" emoji="🗓️">
        <p className="text-xs text-muted">Última revisión: {formatShortDate(lastRecord.date)}</p>
        <p className="text-sm leading-5 text-ink">{lastRecord.reason}</p>
        {nextCheckInDays !== null ? <p className="text-xs text-muted">Próxima revisión en {nextCheckInDays} día(s).</p> : null}
      </Card>
    );
  }
  return (
    <Card title="Revisión semanal" emoji="🗓️">
      <Notice text="Cuando tengas dos semanas de pesajes compararemos tus promedios y ajustaremos tus calorías si hace falta." />
    </Card>
  );
}

// ───────────────────────────── Plan ─────────────────────────────

export function PlanCard({ ctx }: { ctx: PlanContext }) {
  const { plan, profile, bodyFatPct, assessmentAgeDays } = ctx;
  const stats = [
    { label: 'TMB', value: Math.round(plan.bmr) },
    { label: 'Gasto diario', value: plan.tdee },
    { label: 'Meta', value: plan.targetKcal },
  ];
  return (
    <Card title={`Tu plan · ${GOAL_LABELS[profile.goal]}`} emoji="🎯">
      <div className="grid grid-cols-3 gap-2">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col items-center rounded-2xl bg-elevated/80 py-2.5">
            <span className="text-lg font-bold text-ink">{s.value}</span>
            <span className="text-xs text-muted">{s.label}</span>
          </div>
        ))}
      </div>
      {bodyFatPct !== null ? <p className="text-xs text-muted">% graso estimado hoy: {formatNumber(bodyFatPct, 1)} %</p> : null}
      <ul className="flex flex-col gap-1.5">
        {plan.explanation.map((line) => (
          <li key={line} className="text-sm leading-5 text-muted">• {line}</li>
        ))}
      </ul>
      {plan.macros.warnings.map((w) => (
        <Notice key={w} tone="warn" text={w} />
      ))}
      {assessmentAgeDays !== null && assessmentAgeDays > ASSESSMENT_STALE_DAYS ? (
        <Notice tone="warn" text={`Tu última evaluación corporal tiene ${assessmentAgeDays} días. Repetirla mejora la precisión de tu gasto energético.`} />
      ) : null}
    </Card>
  );
}
