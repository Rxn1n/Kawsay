import { useLiveQuery } from 'dexie-react-hooks';
import { useRef, useState } from 'react';

import { Button, Card, Chip, Loading, Notice, Page, confirmAction } from '../components/ui';
import { todayLocalISODate } from '../core/dateUtils';
import { GOAL_LABELS } from '../core/metabolism';
import type { ActivityLevel, Goal } from '../core/types';
import { countBackupRows, resetAllData, restoreBackup } from '../db/backup';
import { db } from '../db/db';
import { listAdjustments, updateProfile } from '../db/repositories';
import { formatKg, formatShortDate } from '../lib/format';
import { navigate } from '../router';
import { exportBackup, readBackupFile } from '../services/backupFiles';
import { changeActivityLevel, changeGoal, loadPlanContext } from '../services/planService';
import { releaseVisionModel } from '../services/vision/mediapipe';
import { removeCustomModel, type ModelKind } from '../services/vision/models';
import { APP_VERSION } from '../config';
import { InstallHint } from './onboarding';

const GOALS: Goal[] = ['cut', 'maintain', 'bulk'];
const ACTIVITY: { value: ActivityLevel; label: string }[] = [
  { value: 'sedentary', label: 'Sedentario' },
  { value: 'light', label: 'Ligero' },
  { value: 'moderate', label: 'Moderado' },
  { value: 'active', label: 'Activo' },
  { value: 'very_active', label: 'Muy activo' },
];
const MODEL_TITLES: Record<ModelKind, string> = { food: 'Clasificador de comida', pose: 'Pose y silueta' };

const errorMessage = (e: unknown) => (e instanceof Error ? e.message : 'Ocurrió un error inesperado.');

export function Settings() {
  const today = todayLocalISODate();
  const fileRef = useRef<HTMLInputElement>(null);
  const data = useLiveQuery(async () => ({
    ctx: await loadPlanContext(db, today),
    history: await listAdjustments(db, 5),
    customModels: await db.ml_models.toArray(),
  }), [today]);
  const [busy, setBusy] = useState<null | 'export' | 'import' | 'reset'>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  if (!data) return <Loading />;
  const { ctx, history, customModels } = data;
  if (!ctx) {
    return (
      <Page withTabBar>
        <Notice tone="error" text="No hay perfil configurado." />
        <Button label="Configurar" onClick={() => navigate('/onboarding', { replace: true })} />
      </Page>
    );
  }
  const { profile } = ctx;

  const run = async (fn: () => Promise<void>) => {
    setMessage(null);
    try {
      await fn();
    } catch (e) {
      setMessage({ tone: 'error', text: errorMessage(e) });
    }
  };

  const onGoal = (goal: Goal) => {
    if (goal === profile.goal) return;
    if (confirmAction(`¿Cambiar a ${GOAL_LABELS[goal]}? Tu meta se recalculará y la revisión semanal empezará de cero (necesita dos semanas de datos).`)) {
      void run(() => changeGoal(db, goal, today));
    }
  };

  const onExport = async () => {
    setBusy('export');
    setMessage(null);
    try {
      const { rows, method } = await exportBackup(db);
      setMessage({ tone: 'success', text: `Respaldo con ${rows} registros ${method === 'share' ? 'listo para guardar' : 'descargado'}.` });
    } catch (e) {
      setMessage({ tone: 'error', text: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const onImportFile = async (file: File | undefined) => {
    if (!file) return;
    setBusy('import');
    setMessage(null);
    try {
      const backup = await readBackupFile(file);
      const when = backup.exportedAt ? ` del ${formatShortDate(backup.exportedAt.slice(0, 10))}` : '';
      if (!confirmAction(`Se reemplazarán TODOS tus datos por el respaldo${when} (${countBackupRows(backup)} registros). No se puede deshacer. ¿Continuar?`)) return;
      const { rows } = await restoreBackup(db, backup);
      setMessage({ tone: 'success', text: `Respaldo restaurado (${rows} registros).` });
    } catch (e) {
      setMessage({ tone: 'error', text: `No se restauró nada: ${errorMessage(e)}` });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const onReset = async () => {
    if (!confirmAction('Se eliminarán tu perfil, pesos, comidas y evaluaciones de este teléfono. Exporta un respaldo antes si quieres conservarlos. ¿Borrar todo?')) return;
    setBusy('reset');
    try {
      await resetAllData(db);
      navigate('/onboarding', { replace: true });
    } catch (e) {
      setMessage({ tone: 'error', text: errorMessage(e) });
    } finally {
      setBusy(null);
    }
  };

  const rows: [string, string][] = [
    ['Sexo', profile.sex === 'male' ? 'Hombre' : 'Mujer'],
    ['Edad', `${ctx.age} años`],
    ['Altura', `${profile.heightCm} cm`],
    ['Último peso', `${formatKg(ctx.weightKg)} (${formatShortDate(ctx.weightDate)})`],
    ['Meta actual', `${ctx.plan.targetKcal} kcal · P ${ctx.plan.macros.proteinG} / C ${ctx.plan.macros.carbsG} / G ${ctx.plan.macros.fatG}`],
  ];

  return (
    <Page withTabBar>
      <h1 className="pt-2 text-2xl font-bold text-ink">Ajustes</h1>
      {message ? <Notice tone={message.tone} text={message.text} /> : null}
      <InstallHint />

      <Card title="Perfil">
        {rows.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 text-sm">
            <span className="text-muted">{label}</span>
            <span className="text-right text-ink">{value}</span>
          </div>
        ))}
      </Card>

      <Card title="Objetivo">
        <div className="flex flex-wrap gap-2">
          {GOALS.map((g) => (
            <Chip key={g} label={GOAL_LABELS[g]} selected={profile.goal === g} onClick={() => onGoal(g)} />
          ))}
        </div>
        <p className="text-xs text-muted">Objetivo actual desde el {formatShortDate(profile.goalStartedOn)}.</p>
      </Card>

      <Card title="Nivel de actividad">
        <div className="flex flex-wrap gap-2">
          {ACTIVITY.map((a) => (
            <Chip
              key={a.value}
              label={a.label}
              selected={profile.activityLevel === a.value}
              onClick={() => a.value !== profile.activityLevel && void run(() => changeActivityLevel(db, a.value, today))}
            />
          ))}
        </div>
      </Card>

      <Card
        title="Ajuste automático semanal"
        right={
          <label className="relative inline-flex cursor-pointer items-center">
            <input
              type="checkbox"
              className="peer sr-only"
              checked={profile.autoAdjust}
              onChange={(e) => void run(() => updateProfile(db, { autoAdjust: e.target.checked }))}
              aria-label="Ajuste automático semanal"
            />
            <span className="h-7 w-12 rounded-full bg-line transition peer-checked:bg-accent" />
            <span className="absolute left-1 h-5 w-5 rounded-full bg-ink transition peer-checked:translate-x-5" />
          </label>
        }
      >
        <p className="text-sm leading-5 text-muted">
          Cada 7 días comparamos tu peso promedio con el de la semana anterior y ajustamos tu meta ±150 kcal si no vas al ritmo de tu objetivo.
        </p>
        {history.map((h) => (
          <div key={h.id} className="rounded-lg bg-elevated p-3">
            <p className="text-xs text-muted">
              {formatShortDate(h.date)} · {h.deltaKcal === 0 ? 'sin cambios' : `${h.deltaKcal > 0 ? '+' : ''}${h.deltaKcal} kcal`}
            </p>
            <p className="text-sm leading-5 text-ink">{h.reason}</p>
          </div>
        ))}
      </Card>

      {customModels.length > 0 ? (
        <Card title="Modelos importados">
          {customModels.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-ink">
                {MODEL_TITLES[m.id]} · <span className="text-muted">{m.name}</span>
              </span>
              <Button
                label="Quitar"
                variant="danger"
                compact
                onClick={() =>
                  void run(async () => {
                    await removeCustomModel(db, m.id);
                    releaseVisionModel(m.id);
                  })
                }
              />
            </div>
          ))}
        </Card>
      ) : null}

      <Card title="Tus datos">
        <p className="text-sm leading-5 text-muted">
          Todo vive en este teléfono (IndexedDB). Exporta un respaldo JSON para guardarlo en Archivos o pasarlo a otro dispositivo. También acepta respaldos de la versión nativa.
        </p>
        <Button label="Exportar respaldo" icon="download" variant="secondary" loading={busy === 'export'} onClick={() => void onExport()} />
        <Button label="Importar respaldo" icon="upload" variant="secondary" loading={busy === 'import'} onClick={() => fileRef.current?.click()} />
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onImportFile(e.target.files?.[0])} />
        <Button label="Borrar todos los datos" variant="danger" loading={busy === 'reset'} onClick={() => void onReset()} />
      </Card>

      <p className="pt-2 text-center text-xs text-muted">Kawsay {APP_VERSION} · Open source (MIT) · Sin cuentas ni servidores</p>
    </Page>
  );
}
