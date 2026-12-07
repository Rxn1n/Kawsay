import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';

import { Loading, Notice, Page, Pill } from '../components/ui';
import { todayLocalISODate } from '../core/dateUtils';
import { db } from '../db/db';
import { PlanCard, WeeklyCheckCard, WeightCard } from '../features/dashboard/DashboardCards';
import { DaySummaryCard, MealsCard, NoMealsHint, QuickActions, TipCard, WeekCard, greeting } from '../features/dashboard/HomeCards';
import { formatLongDate } from '../lib/format';
import { loadDashboardData } from '../services/dashboardService';
import { runWeeklyRegulationIfDue, type WeeklyCheck } from '../services/weeklyRegulation';

export function Dashboard() {
  const today = todayLocalISODate();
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
  const target = { proteinG: ctx.plan.macros.proteinG, carbsG: ctx.plan.macros.carbsG, fatG: ctx.plan.macros.fatG };
  const name = ctx.profile.displayName?.trim();

  return (
    <Page withTabBar>
      <header className="flex items-end justify-between gap-3 pt-3">
        <div className="min-w-0">
          <p className="text-sm text-muted first-letter:uppercase">{formatLongDate(today)}</p>
          <h1 className="truncate text-[26px] font-bold leading-tight text-ink">
            {greeting()}
            {name ? `, ${name}` : ''} <span aria-hidden>👋</span>
          </h1>
        </div>
        {data.streak > 1 ? <Pill tone="sun" text={`🔥 ${data.streak}`} /> : null}
      </header>
      <DaySummaryCard consumedKcal={totals.kcal} targetKcal={ctx.plan.targetKcal} consumed={totals} target={target} />
      <QuickActions />
      {meals.length === 0 ? <NoMealsHint /> : null}
      <MealsCard meals={meals} targetKcal={ctx.plan.targetKcal} />
      <WeekCard week={data.week} targetKcal={ctx.plan.targetKcal} streak={data.streak} />
      <WeightCard today={today} todayWeightKg={data.todayWeightKg} weekAvgKg={data.weekAvgKg} weekAvgDeltaKg={data.weekAvgDeltaKg} weights={data.weights} />
      <TipCard today={today} />
      <WeeklyCheckCard weekly={weekly} />
      <PlanCard ctx={ctx} />
    </Page>
  );
}
