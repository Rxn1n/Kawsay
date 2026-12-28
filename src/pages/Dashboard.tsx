import { UpdateNotice } from '../components/UpdateNotice';
import { AssistantLink } from '../components/AssistantLink';
import { Brand, Sierra } from '../components/Sierra';
import { AppearanceDialog } from '../components/Appearance';
import { ProgressShortcut } from '../features/dashboard/ProgressShortcut';
import { WaterCard } from '../features/dashboard/WaterCard';
import { FOCUS } from '../features/plan/focus';
import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';

import { Card, Loading, Notice, Page } from '../components/ui';
import { useLocalDay } from '../lib/lifecycle';
import { db } from '../db/db';
import { PlanCard, WeeklyCheckCard, WeightCard } from '../features/dashboard/DashboardCards';
import { DaySummaryCard, MealsCard, NoMealsHint, QuickActions, TipCard, WeekCard, greeting } from '../features/dashboard/HomeCards';
import { formatLongDate } from '../lib/format';
import { loadDashboardData } from '../services/dashboardService';
import { runWeeklyRegulationIfDue, type WeeklyCheck } from '../services/weeklyRegulation';

export function Dashboard() {
  const today = useLocalDay();
  const [weekly, setWeekly] = useState<WeeklyCheck | null>(null);

  // La revisión semanal escribe en la base, así que va aparte de la consulta reactiva.
  useEffect(() => {
    let active = true;
    runWeeklyRegulationIfDue(db, today)
      .then((w) => active && setWeekly(w))
      .catch(() => active && setWeekly(null));
    return () => {
      active = false;
    };
  }, [today]);

  // useLiveQuery se vuelve a ejecutar solo cuando cambian las tablas consultadas.
  const data = useLiveQuery(() => loadDashboardData(db, today), [today], undefined);

  if (data === undefined) return <Loading />;
  if (!data) {
    return (
      <Page withTabBar>
        <Notice tone="error" text="No encontramos tu perfil o tu peso. Revisa Ajustes." />
      </Page>
    );
  }

  const { ctx, totals, meals } = data;
  const teen = ctx.age < 18;
  const focus = FOCUS[ctx.profile.focus ?? 'energy'];
  const target = { proteinG: ctx.plan.macros.proteinG, carbsG: ctx.plan.macros.carbsG, fatG: ctx.plan.macros.fatG };
  const name = ctx.profile.displayName?.trim();

  return (
    <Page dashboard withTabBar>
      <header className="flex items-center justify-between gap-2">
        <Brand />
        <p className="ml-auto text-xs font-medium text-muted first-letter:uppercase">{formatLongDate(today)}</p>
        <AppearanceDialog />
      </header>
      <UpdateNotice compact />
      <section className="day-hero">
        <Sierra />
        <div className="day-copy">
          <h1>{greeting()}{name && <span>, {name}</span>}</h1>
          {teen ? <details>
            <summary>{focus.label}</summary>
            <p>{focus.description}</p>
          </details> : <p>{meals.length ? 'Registros de hoy · ' + meals.length : 'Tu diario de hoy'}</p>}
          {data.streak > 1 && <small>{data.streak} días seguidos</small>}
        </div>
      </section>
      <div className="day-columns">
        <div className="day-stack">
          <QuickActions />
          <WaterCard key={today} today={today} />
          <AssistantLink today={today} />
          <ProgressShortcut today={today} />
        </div>
        <div className="day-stack">
          {!teen && <DaySummaryCard consumedKcal={totals.kcal} targetKcal={ctx.plan.targetKcal} consumed={totals} target={target} />}
          {meals.length === 0 ? <NoMealsHint /> : null}
          <MealsCard meals={meals} targetKcal={teen ? null : ctx.plan.targetKcal} />
          {data.mealStats.entries > 0 && (
            <Card title="Últimos 7 días" icon="chart">
              <div className="grid grid-cols-3 gap-2 text-center">
                {[[data.mealStats.days, 'Días con datos'], [data.mealStats.entries, 'Registros'], [data.mealStats.distinct, 'Alimentos distintos']].map(([n, label]) => (
                  <div key={label} className="rounded-xl bg-elevated px-1 py-3">
                    <strong className="block text-xl text-accent">{n}</strong>
                    <span className="text-xs text-muted">{label}</span>
                  </div>
                ))}
              </div>
              {!!data.mealStats.frequent.length && <p className="text-sm text-muted">Más frecuentes · {data.mealStats.frequent.join(' · ')}</p>}
            </Card>
          )}
          {!teen && <>
            <WeekCard week={data.week} targetKcal={ctx.plan.targetKcal} streak={data.streak} />
            <WeightCard today={today} todayWeightKg={data.todayWeightKg} weekAvgKg={data.weekAvgKg} weekAvgDeltaKg={data.weekAvgDeltaKg} weights={data.weights} />
            <TipCard today={today} />
            <WeeklyCheckCard weekly={weekly} />
            <PlanCard ctx={ctx} />
          </>}
        </div>
      </div>
    </Page>
  );
}
