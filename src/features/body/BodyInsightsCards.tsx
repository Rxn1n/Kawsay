import { useState } from 'react';

import { Button, Card, Notice, Pill, Stat } from '../../components/ui';
import { bmi as computeBmi } from '../../core/anthropometry';
import { GOAL_LABELS } from '../../core/metabolism';
import type { BiologicalSex, ISODate } from '../../core/types';
import { db } from '../../db/db';
import type { BodyAssessment } from '../../db/models';
import { describeError, resilient } from '../../db/resilience';
import { formatKg, formatNumber } from '../../lib/format';
import { changeGoal, type PlanContext } from '../../services/planService';
import { bmiBand, bmiEstimate, bodyFatBand, bodyFatScale, recommend, waistToHeightBand, type Tone } from './insights';

const TONE_COLOR: Record<Tone, string> = {
  accent: 'var(--color-accent)',
  sun: 'var(--color-sun)',
  coral: 'var(--color-coral)',
  sky: 'var(--color-sky)',
  violet: 'var(--color-violet)',
};

/** Escala horizontal de % graso con las categorías y un marcador. */
export function BodyFatScale({ pct, sex, low, high }: { pct: number; sex: BiologicalSex; low?: number; high?: number }) {
  const segs = bodyFatScale(sex);
  const min = segs[0]!.from;
  const max = segs[segs.length - 1]!.to;
  const pos = (v: number) => `${((Math.min(max, Math.max(min, v)) - min) / (max - min)) * 100}%`;
  return (
    <div className="flex flex-col gap-1.5" aria-hidden>
      <div className="relative h-3">
        <div className="absolute inset-0 flex overflow-hidden rounded-full">
          {segs.map((s) => (
            <div key={s.band.label} style={{ flex: s.to - s.from, backgroundColor: TONE_COLOR[s.band.tone], opacity: 0.75 }} />
          ))}
        </div>
        {low !== undefined && high !== undefined ? (
          <div className="absolute -inset-y-0.5 rounded-full border-2 border-ink/60" style={{ left: pos(low), width: `calc(${pos(high)} - ${pos(low)})` }} />
        ) : null}
        <div className="absolute -top-1.5 h-6 w-1.5 -translate-x-1/2 rounded-full bg-ink shadow" style={{ left: pos(pct) }} />
      </div>
      <div className="flex justify-between text-[10px] text-muted">
        {segs.map((s) => (
          <span key={s.band.label} className="flex-1 text-center" style={{ flex: s.to - s.from }}>
            {s.band.label}
          </span>
        ))}
      </div>
    </div>
  );
}

/** Resumen de composición corporal; sin evaluación usa una estimación por IMC. */
export function CompositionCard({ ctx, active }: { ctx: PlanContext; active: BodyAssessment | null }) {
  const { profile, weightKg, age } = ctx;
  const fallback = bmiEstimate({ sex: profile.sex, age, heightCm: profile.heightCm, weightKg });
  const pct = ctx.bodyFatPct ?? active?.bodyFatPct ?? fallback.bodyFatPct;
  const estimatedOnly = !active || active.method === 'bmi_estimate';
  const low = active?.lowPct ?? fallback.lowPct;
  const high = active?.highPct ?? fallback.highPct;
  const band = bodyFatBand(pct, profile.sex);
  const bmiValue = computeBmi(weightKg, profile.heightCm);
  const bmiB = bmiBand(bmiValue);
  const fatKg = (weightKg * pct) / 100;
  const leanKg = weightKg - fatKg;
  const waist = active?.waistCm ?? null;
  const whtr = waist ? waist / profile.heightCm : null;

  return (
    <Card tone="accent">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="text-xs text-muted">{estimatedOnly ? 'Grasa corporal estimada' : 'Grasa corporal'}</p>
          <p className="text-5xl font-bold tabular-nums text-ink">
            {formatNumber(pct, 1)}
            <span className="text-2xl text-muted"> %</span>
          </p>
          <p className="text-xs text-muted">
            rango {formatNumber(low, 1)}–{formatNumber(high, 1)} %
          </p>
        </div>
        <div className="flex flex-col items-end gap-1.5">
          <Pill tone={band.tone} text={band.label} />
          {estimatedOnly ? <Pill text="Por IMC y edad" /> : null}
        </div>
      </div>
      <BodyFatScale pct={pct} sex={profile.sex} low={low} high={high} />
      <p className="text-sm leading-5 text-ink/90">{band.description}</p>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Masa magra" value={formatKg(leanKg)} sub="músculo, huesos, agua" />
        <Stat label="Masa grasa" value={formatKg(fatKg)} />
        <Stat label="IMC" value={formatNumber(bmiValue, 1)} sub={bmiB.label} tone={TONE_COLOR[bmiB.tone]} />
        {whtr ? (
          <Stat label="Cintura / altura" value={formatNumber(whtr, 2)} sub={waistToHeightBand(whtr).label} tone={TONE_COLOR[waistToHeightBand(whtr).tone]} />
        ) : (
          <Stat label="Peso actual" value={formatKg(weightKg)} />
        )}
      </div>
      {estimatedOnly ? (
        <Notice text="Esta cifra sale de tu IMC y edad (±5 puntos). Mide tu cintura y cuello con una cinta o analiza una foto para un valor mucho más preciso." />
      ) : null}
    </Card>
  );
}

/** Recomendación de objetivo, peso meta y calorías. */
export function RecommendationCard({ ctx, today }: { ctx: PlanContext; today: ISODate }) {
  const { profile, weightKg, age, plan } = ctx;
  const pct = ctx.bodyFatPct ?? bmiEstimate({ sex: profile.sex, age, heightCm: profile.heightCm, weightKg }).bodyFatPct;
  const rec = recommend({ sex: profile.sex, heightCm: profile.heightCm, weightKg, bodyFatPct: pct });
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const matches = rec.goal === profile.goal;

  const apply = async () => {
    setSaving(true);
    setError(null);
    try {
      await resilient(() => changeGoal(db, rec.goal, today));
    } catch (e) {
      setError(describeError(e));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Lo que te recomiendo" emoji="🎯" tone="sky">
      <div className="flex flex-col gap-1">
        <p className="text-lg font-bold text-ink">{rec.title}</p>
        <p className="text-sm leading-5 text-ink/90">{rec.reason}</p>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Peso recomendado" value={`${formatNumber(rec.targetWeight.min, 0)}–${formatNumber(rec.targetWeight.max, 0)} kg`} sub={`hoy ${formatKg(weightKg)}`} />
        <Stat
          label={rec.weeks ? 'Tiempo estimado' : 'Ritmo'}
          value={rec.weeks ? `${rec.weeks.min}–${rec.weeks.max} sem` : 'Mantener'}
          sub={rec.weeks ? `${rec.deltaKg > 0 ? '+' : '−'}${formatNumber(Math.abs(rec.deltaKg), 1)} kg aprox.` : 'peso estable ±0,25 %/sem'}
        />
        <Stat label="Calorías diarias" value={`${plan.targetKcal}`} sub={`objetivo actual: ${GOAL_LABELS[profile.goal].toLowerCase()}`} />
        <Stat label="Proteína diaria" value={`${plan.macros.proteinG} g`} sub={`C ${plan.macros.carbsG} g · G ${plan.macros.fatG} g`} />
      </div>
      {matches ? (
        <Notice tone="success" text={`Tu plan actual (${GOAL_LABELS[profile.goal].toLowerCase()}) ya coincide con esta recomendación.`} />
      ) : (
        <>
          <Notice tone="warn" text={`Tu objetivo actual es ${GOAL_LABELS[profile.goal].toLowerCase()}. Puedes cambiarlo a ${GOAL_LABELS[rec.goal].toLowerCase()}: recalculamos tus calorías y macros.`} />
          <Button label={`Cambiar mi objetivo a ${GOAL_LABELS[rec.goal].toLowerCase()}`} loading={saving} onClick={() => void apply()} />
        </>
      )}
      {error ? <Notice tone="error" text={error} /> : null}
      <ul className="flex flex-col gap-2">
        {rec.tips.map((t) => (
          <li key={t} className="flex gap-2 text-sm leading-5 text-ink/90">
            <span className="text-accent">✓</span>
            <span>{t}</span>
          </li>
        ))}
      </ul>
      <p className="text-[11px] leading-4 text-muted">Orientación general basada en tu composición corporal; no reemplaza la consulta con un profesional de salud.</p>
    </Card>
  );
}
