import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState } from 'react';

import { Card, Loading, Notice, Page } from '../components/ui';
import { todayLocalISODate } from '../core/dateUtils';
import { db } from '../db/db';
import { CalorieRing, MacroProgress, MealsTodayCard, PlanCard, WeeklyCheckCard, WeightCard } from '../features/dashboard/DashboardCards';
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

  return (
    <Page withTabBar>
      <div className="flex flex-col gap-0.5 pt-2">
        <p className="text-sm text-muted first-letter:uppercase">{formatLongDate(today)}</p>
        <h1 className="text-2xl font-bold text-ink">{ctx.profile.displayName ? `Hola, ${ctx.profile.displayName}` : 'Tu día'}</h1>
      </div>
      <Card>
        <div className="flex flex-col items-center gap-2 py-2">
          <CalorieRing consumed={totals.kcal} target={ctx.plan.targetKcal} />
          <p className="text-sm text-muted">
            {totals.kcal} de {ctx.plan.targetKcal} kcal consumidas
          </p>
        </div>
        <MacroProgress consumed={totals} target={target} />
      </Card>
      <MealsTodayCard meals={meals} />
      <WeightCard today={today} todayWeightKg={data.todayWeightKg} weekAvgKg={data.weekAvgKg} weekAvgDeltaKg={data.weekAvgDeltaKg} />
      <WeeklyCheckCard weekly={weekly} />
      <PlanCard ctx={ctx} />
    </Page>
  );
}
