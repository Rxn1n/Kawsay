import { clearSearchViews } from '../features/food/searchViews';
import { resetReminders } from '../lib/reminderStore';
import { resetAppearance } from '../lib/appearance';
import { AppearancePicker } from '../components/Appearance';
import { FOCUS, FOCUS_KEYS, TEEN_NOTE } from '../features/plan/focus';
import { useLiveQuery } from 'dexie-react-hooks';
import { describeError as errorMessage } from '../db/resilience';
import { useEffect, useRef, useState } from 'react';

import { Button, Card, Chip, Loading, Notice, Page, confirmAction } from '../components/ui';
import { useLocalDay } from '../lib/lifecycle';
import { GOAL_LABELS } from '../core/metabolism';
import type { ActivityLevel, Goal } from '../core/types';
import { type BackupFile, prepareBackup, countBackupRows, resetAllData, restoreBackup } from '../db/backup';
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

async function modelList() {
  return (await db.ml_models.toCollection().primaryKeys()).map(id => ({ id }));
}

function backupDate(date: string) {
  const time = Date.parse(date);
  return Number.isFinite(time) ? new Date(time).toLocaleString('es-EC') : 'Fecha desconocida';
}

export function Settings() {
  const today = useLocalDay();
  const fileRef = useRef<HTMLInputElement>(null);
  const data = useLiveQuery(async () => ({
    ctx: await loadPlanContext(db, today),
    history: await listAdjustments(db, 5),
    customModels: await modelList(),
  }), [today]);
  const [busy, setBusy] = useState<null | 'export' | 'import' | 'reset'>(null);
  const [message, setMessage] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const [preview, setPreview] = useState<BackupFile | null>(null);
  const review = useRef<HTMLDivElement>(null);
  const feedback = useRef<HTMLDivElement>(null);
  useEffect(() => { if (preview) review.current?.scrollIntoView({ block: 'center' }); }, [preview]);
  useEffect(() => { if (message) feedback.current?.scrollIntoView({ block: 'center' }); }, [message]);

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
    if (!file || busy) return;
    setPreview(null);
    setBusy('import');
    setMessage(null);
    try {
      const backup = await readBackupFile(file);
      prepareBackup(backup);
      setPreview(backup);
    } catch (e) {
      setMessage({ tone: 'error', text: errorMessage(e, 'No se pudo leer el respaldo.') });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const applyBackup = async () => {
    if (!preview || busy || !confirmAction('¿Reemplazar tus registros locales con esta copia? No se puede deshacer.')) return;
    setBusy('import');
    setMessage(null);
    try {
      const { rows } = await restoreBackup(db, preview);
      clearSearchViews();
      setPreview(null);
      setMessage({ tone: 'success', text: `Respaldo restaurado (${rows} registros).` });
    } catch (e) {
      setMessage({ tone: 'error', text: `No se restauró nada: ${errorMessage(e)}` });
    } finally {
      setBusy(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const onReset = async () => {
    if (!confirmAction('Se eliminarán el perfil, las preferencias visuales, los recordatorios locales, la despensa, los registros de Kawsay y el vínculo con KAGE. Se conservarán los modelos importados. Exporta un respaldo antes si quieres conservarlos. ¿Borrar todo?')) return;
    setBusy('reset');
    try {
      await resetAllData(db);
      clearSearchViews();
      resetAppearance();
      resetReminders();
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
      <Button label="Almacenamiento y conexión" icon="folder" variant="secondary" onClick={() => navigate('/storage')} />
      <Button label="Recordatorios" variant="secondary" icon="bell" onClick={() => navigate('/reminders')} />
      <Card title="Apariencia" icon="palette"><AppearancePicker /></Card>
      {message ? <div ref={feedback} role="status"><Notice tone={message.tone} text={message.text} /></div> : null}
      <InstallHint />

      <Card title="Perfil">
        {rows.filter(([label]) => ctx.age >= 18 || label !== 'Meta actual').map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 text-sm">
            <span className="text-muted">{label}</span>
            <span className="text-right text-ink">{value}</span>
          </div>
        ))}
      </Card>

      {ctx.age < 18 ? <Card title="Meta de entrenamiento">
        <div className="flex flex-wrap gap-2">
          {FOCUS_KEYS.map(key => <Chip key={key} label={FOCUS[key].label}
            selected={(profile.focus ?? 'energy') === key}
            onClick={() => void run(() => updateProfile(db, { focus: key, goal: 'maintain', autoAdjust: false, targetKcal: null }))} />)}
        </div>
        <p className="text-sm text-muted">{TEEN_NOTE}</p>
      </Card> : <Card title="Objetivo">
        <div className="flex flex-wrap gap-2">
          {GOALS.map((g) => (
            <Chip key={g} label={GOAL_LABELS[g]} selected={profile.goal === g} onClick={() => onGoal(g)} />
          ))}
        </div>
        <p className="text-xs text-muted">Objetivo actual desde el {formatShortDate(profile.goalStartedOn)}.</p>
      </Card>}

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

      {ctx.age >= 18 && <Card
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
      </Card>}

      {customModels.length > 0 ? (
        <Card title="Modelos importados">
          {customModels.map((m) => (
            <div key={m.id} className="flex items-center justify-between gap-3 text-sm">
              <span className="text-ink">
                {MODEL_TITLES[m.id]}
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

      <Card title="RXN–KAGE" tone="violet">
        <p className="text-sm text-muted">Trae tus entrenamientos al calendario y consulta cómo te sentiste en esos días.</p>
        <Button variant="secondary" label="Conexión con KAGE" icon="dumbbell" onClick={() => navigate('/kage')} />
      </Card>
      <Card title="Tus datos">
        <p className="text-sm leading-5 text-muted">
          Todo vive en este teléfono (IndexedDB). Exporta un respaldo JSON para guardarlo en Archivos o pasarlo a otro dispositivo. También acepta respaldos de la versión nativa.
        </p>
        <Button label="Exportar respaldo" icon="download" variant="secondary" disabled={!!busy} loading={busy === 'export'} onClick={() => void onExport()} />
        <Button label="Importar respaldo" icon="upload" variant="secondary" disabled={!!busy} loading={busy === 'import'} onClick={() => fileRef.current?.click()} />
        <input ref={fileRef} type="file" accept="application/json,.json" className="hidden" onChange={(e) => void onImportFile(e.target.files?.[0])} />
        {preview && <div ref={review} className="flex flex-col gap-3 rounded-2xl bg-elevated p-4 text-sm">
          <h3 className="font-bold">Revisar respaldo</h3>
          <p>{backupDate(preview.exportedAt)} · {countBackupRows(preview)} registros con catálogo</p>
          <dl className="grid grid-cols-[1fr_auto] gap-1">
            <dt>Entradas de comida</dt><dd>{preview.tables.daily_meals.length}</dd>
            <dt>Hidratación</dt><dd>{preview.tables.hydration.length}</dd>
            <dt>Semanas de menú</dt><dd>{preview.tables.meal_weeks.length}</dd>
            <dt>Lotes en despensa</dt><dd>{preview.tables.pantry_lots.length}</dd>
            <dt>Registros diarios</dt><dd>{preview.tables.check_ins.length}</dd>
            <dt>Evaluaciones</dt><dd>{preview.tables.body_assessments.length}</dd>
          </dl>
          <Notice tone="warn" text="Restaurar reemplazará tus registros actuales. Puedes exportarlos antes de continuar." />
          <Button label="Cancelar" variant="secondary" disabled={!!busy} onClick={() => setPreview(null)} />
          <Button label="Restaurar ahora" variant="danger" disabled={!!busy} onClick={() => void applyBackup()} />
        </div>}
        <Button disabled={!!busy || !!preview} label="Borrar todos los datos" variant="danger" loading={busy === 'reset'} onClick={() => void onReset()} />
      </Card>

      <p className="pt-2 text-center text-xs text-muted">Kawsay {APP_VERSION} · Open source (MIT) · Sin cuentas ni servidores</p>
    </Page>
  );
}
