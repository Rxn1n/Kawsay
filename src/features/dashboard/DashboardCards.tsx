import { useState } from 'react';

import { Button, Card, Notice, NumberField, ProgressBar, confirmAction } from '../../components/ui';
import { GOAL_LABELS } from '../../core/metabolism';
import type { ISODate } from '../../core/types';
import { db } from '../../db/db';
import { describeError, resilient } from '../../db/resilience';
import type { Meal } from '../../db/models';
import { deleteMeal } from '../../db/repositories';
import { formatKg, formatNumber, formatShortDate } from '../../lib/format';
import { MEAL_TYPES, MEAL_TYPE_LABELS, parseDecimal } from '../../lib/nutrition';
import { navigate } from '../../router';
import { ASSESSMENT_STALE_DAYS, logWeight, type PlanContext } from '../../services/planService';
import type { WeeklyCheck } from '../../services/weeklyRegulation';

// ───────────────────────────── Anillo de calorías ─────────────────────────────

export function CalorieRing({ consumed, target, size = 176, stroke = 14 }: { consumed: number; target: number; size?: number; stroke?: number }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const ratio = target > 0 ? consumed / target : 0;
  const over = consumed > target;
  const remaining = Math.round(target - consumed);
  return (
    <div className="relative flex items-center justify-center" style={{ width: size, height: size }} aria-label={`${consumed} de ${target} kilocalorías`}>
      <svg width={size} height={size} className="absolute -rotate-90">
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--color-line)" strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={over ? 'var(--color-warn)' : 'var(--color-accent)'}
          strokeWidth={stroke}
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={c * (1 - Math.min(1, Math.max(0, ratio)))}
          strokeLinecap="round"
          fill="none"
          style={{ transition: 'stroke-dashoffset 400ms ease' }}
        />
      </svg>
      <div className="flex flex-col items-center">
        <span className="text-4xl font-bold text-ink">{Math.abs(remaining)}</span>
        <span className="text-sm text-muted">{over ? 'kcal de más' : 'kcal restantes'}</span>
      </div>
    </div>
  );
}

// ───────────────────────────── Macros ─────────────────────────────

const MACRO_ROWS = [
  { key: 'proteinG', label: 'Proteína', color: 'var(--color-protein)' },
  { key: 'carbsG', label: 'Carbohidratos', color: 'var(--color-carbs)' },
  { key: 'fatG', label: 'Grasas', color: 'var(--color-fat)' },
] as const;

type Macros = { proteinG: number; carbsG: number; fatG: number };

export function MacroProgress({ consumed, target }: { consumed: Macros; target: Macros }) {
  return (
    <div className="flex flex-col gap-3">
      {MACRO_ROWS.map((row) => {
        const c = Math.round(consumed[row.key]);
        const t = target[row.key];
        return (
          <div key={row.key} className="flex flex-col gap-1.5">
            <div className="flex justify-between text-sm">
              <span className="text-ink">{row.label}</span>
              <span className="text-muted">
                <span className="font-semibold text-ink">{c}</span> / {t} g
              </span>
            </div>
            <ProgressBar value={t > 0 ? c / t : 0} color={row.color} />
          </div>
        );
      })}
    </div>
  );
}

// ───────────────────────────── Comidas de hoy ─────────────────────────────

export function MealsTodayCard({ meals }: { meals: Meal[] }) {
  const remove = async (m: Meal) => {
    if (!confirmAction(`¿Quitar "${m.foodName}" de hoy?`)) return;
    try {
      await resilient(() => deleteMeal(db, m.id));
    } catch (e) {
      window.alert(describeError(e, 'No se pudo quitar la comida.'));
    }
  };
  return (
    <Card title="Comidas de hoy" right={<Button label="Agregar" icon="plus" compact onClick={() => navigate('/food/search')} />}>
      {meals.length === 0 ? (
        <p className="text-sm text-muted">Aún no registras comidas hoy. Escanea un código, saca una foto o busca en el catálogo.</p>
      ) : (
        MEAL_TYPES.map((type) => {
          const items = meals.filter((m) => m.mealType === type);
          if (items.length === 0) return null;
          return (
            <div key={type} className="flex flex-col gap-1">
              <div className="flex justify-between text-xs">
                <span className="font-semibold uppercase tracking-wide text-muted">{MEAL_TYPE_LABELS[type]}</span>
                <span className="text-muted">{Math.round(items.reduce((s, m) => s + m.kcal, 0))} kcal</span>
              </div>
              {items.map((m) => (
                <div key={m.id} className="flex items-center gap-3 py-1">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm text-ink">{m.foodName}</p>
                    <p className="text-xs text-muted">
                      {m.portionLabel ? `${m.portionLabel} · ` : ''}
                      {m.grams !== null ? `${formatNumber(m.grams)} g · ` : ''}P {formatNumber(m.proteinG)} · C {formatNumber(m.carbsG)} · G {formatNumber(m.fatG)}
                    </p>
                  </div>
                  <span className="text-sm font-semibold text-ink">{Math.round(m.kcal)}</span>
                  <button type="button" onClick={() => void remove(m)} className="tap p-1 text-muted" aria-label={`Eliminar ${m.foodName}`}>
                    ×
                  </button>
                </div>
              ))}
            </div>
          );
        })
      )}
    </Card>
  );
}

// ───────────────────────────── Peso ─────────────────────────────

export function WeightCard({ today, todayWeightKg, weekAvgKg, weekAvgDeltaKg }: { today: ISODate; todayWeightKg: number | null; weekAvgKg: number | null; weekAvgDeltaKg: number | null }) {
  const [text, setText] = useState('');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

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
    } catch (e) {
      setError(describeError(e, 'No se pudo guardar el peso.'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card title="Peso">
      <div className="grid grid-cols-2 gap-3">
        <div className="rounded-xl bg-elevated p-3">
          <p className="text-xs text-muted">Hoy</p>
          <p className="text-xl font-bold text-ink">{todayWeightKg !== null ? formatKg(todayWeightKg) : '—'}</p>
        </div>
        <div className="rounded-xl bg-elevated p-3">
          <p className="text-xs text-muted">Promedio 7 días</p>
          <p className="text-xl font-bold text-ink">{weekAvgKg !== null ? formatKg(weekAvgKg) : '—'}</p>
          {weekAvgDeltaKg !== null ? (
            <p className="text-xs text-muted">
              {weekAvgDeltaKg > 0 ? '+' : weekAvgDeltaKg < 0 ? '−' : ''}
              {formatNumber(Math.abs(weekAvgDeltaKg), 2)} kg vs semana anterior
            </p>
          ) : null}
        </div>
      </div>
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
      <Card title="Revisión semanal">
        <Notice text="El ajuste automático está desactivado. Puedes activarlo en Ajustes." />
      </Card>
    );
  }
  if (result) {
    const tone = result.status === 'on_track' ? 'success' : result.status === 'below_range' || result.status === 'above_range' ? 'warn' : 'info';
    return (
      <Card title={result.adjusted ? 'Ajustamos tus calorías' : 'Revisión semanal'}>
        <Notice tone={tone} text={result.reason} />
      </Card>
    );
  }
  if (lastRecord) {
    return (
      <Card title="Revisión semanal">
        <p className="text-xs text-muted">Última revisión: {formatShortDate(lastRecord.date)}</p>
        <p className="text-sm leading-5 text-ink">{lastRecord.reason}</p>
        {nextCheckInDays !== null ? <p className="text-xs text-muted">Próxima revisión en {nextCheckInDays} día(s).</p> : null}
      </Card>
    );
  }
  return (
    <Card title="Revisión semanal">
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
    <Card title={`Tu plan · ${GOAL_LABELS[profile.goal]}`}>
      <div className="grid grid-cols-3 gap-2">
        {stats.map((s) => (
          <div key={s.label} className="flex flex-col items-center rounded-xl bg-elevated py-2.5">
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
