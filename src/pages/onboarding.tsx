import { useMemo, useState } from 'react';

import { Icon, type IconName } from '../components/Icon';
import { Button, Card, Notice, NumberField, OptionCard, Page } from '../components/ui';
import { todayLocalISODate } from '../core/dateUtils';
import { GOAL_LABELS } from '../core/metabolism';
import type { ActivityLevel, Goal } from '../core/types';
import { db } from '../db/db';
import { describeError, resilient } from '../db/resilience';
import { EstimateResultCard, ManualEstimateForm } from '../features/body/ManualEstimateForm';
import { computeManualEstimate, type ManualEstimateResult } from '../features/body/manualEstimate';
import { draftToInput, useOnboarding, validateBasics, type BodyFatMode } from '../features/onboarding/OnboardingContext';
import { StepHeader } from '../features/onboarding/StepHeader';
import { MacroTargetsRow } from '../features/plan/MacroTargetsRow';
import { parseDecimal } from '../lib/nutrition';
import { isIos, isStandalone } from '../lib/platform';
import { navigate } from '../router';
import { completeOnboarding, previewPlan } from '../services/planService';

// ───────────────────────────── Bienvenida ─────────────────────────────

const FEATURES: { icon: IconName; title: string; text: string }[] = [
  { icon: 'lock', title: 'Tus datos no salen del teléfono', text: 'Sin cuentas ni servidores. Todo se guarda en tu dispositivo.' },
  { icon: 'calculator', title: 'Plan basado en fórmulas científicas', text: 'Calorías y macros con Mifflin-St Jeor o Katch-McArdle.' },
  { icon: 'trend', title: 'Se ajusta a tu progreso real', text: 'Cada semana revisamos tu peso promedio y afinamos tus calorías, explicando por qué.' },
];

export function InstallHint() {
  if (!isIos() || isStandalone()) return null;
  return (
    <div className="flex gap-3 rounded-2xl border border-accent/40 bg-elevated p-4">
      <Icon name="share" className="mt-0.5 text-accent" />
      <p className="text-sm leading-5 text-ink">
        <span className="font-semibold">Instálala en tu iPhone:</span> toca <span className="font-semibold">Compartir</span> en Safari y luego{' '}
        <span className="font-semibold">«Agregar a pantalla de inicio»</span>. Se abrirá a pantalla completa y funcionará sin conexión.
      </p>
    </div>
  );
}

export function Welcome() {
  return (
    <Page footer={<Button label="Empezar" onClick={() => navigate('/onboarding/basics')} />}>
      <div className="flex flex-col items-center gap-3 pt-10 pb-4">
        <div className="flex h-20 w-20 items-center justify-center rounded-3xl bg-elevated text-accent">
          <Icon name="dumbbell" size={44} />
        </div>
        <h1 className="text-4xl font-bold text-ink">Kawsay</h1>
        <p className="text-center text-sm italic text-accent">«vida» en kichwa</p>
        <p className="text-center text-base text-muted">Tu entrenador de nutrición gratuito, abierto y sin conexión.</p>
      </div>
      <InstallHint />
      {FEATURES.map((f) => (
        <div key={f.title} className="flex gap-4 rounded-2xl bg-card p-4">
          <Icon name={f.icon} size={26} className="text-accent" />
          <div className="flex flex-1 flex-col gap-1">
            <p className="text-base font-semibold text-ink">{f.title}</p>
            <p className="text-sm leading-5 text-muted">{f.text}</p>
          </div>
        </div>
      ))}
      <p className="pt-2 text-center text-xs leading-4 text-muted">
        Kawsay es una herramienta educativa y no sustituye el consejo de un profesional de la salud.
      </p>
    </Page>
  );
}

// ───────────────────────────── Datos base ─────────────────────────────

export function Basics() {
  const { draft, update } = useOnboarding();
  const [submitted, setSubmitted] = useState(false);
  const errors = validateBasics(draft);
  const shown = submitted ? errors : {};
  const next = () => {
    setSubmitted(true);
    if (Object.keys(errors).length === 0) navigate('/onboarding/activity');
  };
  return (
    <Page footer={<Button label="Continuar" onClick={next} />}>
      <StepHeader step={1} title="Cuéntanos sobre ti" subtitle="Estos datos se usan para estimar tu gasto energético. Solo se guardan en tu teléfono." />
      <div className="flex flex-col gap-2" role="radiogroup" aria-label="Sexo biológico">
        <p className="text-sm font-medium text-muted">Sexo biológico</p>
        <OptionCard title="Hombre" icon="body" selected={draft.sex === 'male'} onClick={() => update({ sex: 'male' })} />
        <OptionCard title="Mujer" icon="body" selected={draft.sex === 'female'} onClick={() => update({ sex: 'female' })} />
        {shown.sex ? <p className="text-xs text-danger">{shown.sex}</p> : null}
      </div>
      <NumberField label="Edad" value={draft.age} onChange={(age) => update({ age })} suffix="años" placeholder="30" integer error={shown.age} />
      <NumberField label="Altura" value={draft.heightCm} onChange={(heightCm) => update({ heightCm })} suffix="cm" placeholder="170" error={shown.heightCm} />
      <NumberField
        label="Peso actual"
        value={draft.weightKg}
        onChange={(weightKg) => update({ weightKg })}
        suffix="kg"
        placeholder="70,5"
        hint="Mejor por la mañana, en ayunas."
        error={shown.weightKg}
      />
    </Page>
  );
}

// ───────────────────────────── Actividad ─────────────────────────────

const ACTIVITY_OPTIONS: { value: ActivityLevel; title: string; description: string }[] = [
  { value: 'sedentary', title: 'Sedentario', description: 'Trabajo de escritorio y poco o ningún ejercicio.' },
  { value: 'light', title: 'Ligero', description: 'Ejercicio suave 1–3 días por semana.' },
  { value: 'moderate', title: 'Moderado', description: 'Entrenas 3–5 días por semana.' },
  { value: 'active', title: 'Activo', description: 'Entrenamiento intenso 6–7 días por semana.' },
  { value: 'very_active', title: 'Muy activo', description: 'Trabajo físico exigente además de entrenar a diario.' },
];

export function Activity() {
  const { draft, update } = useOnboarding();
  return (
    <Page footer={<Button label="Continuar" disabled={!draft.activityLevel} onClick={() => navigate('/onboarding/body-fat')} />}>
      <StepHeader step={2} title="¿Qué tan activo eres?" subtitle="Si dudas entre dos niveles, elige el más bajo: la revisión semanal corregirá la diferencia." />
      <div className="flex flex-col gap-2" role="radiogroup">
        {ACTIVITY_OPTIONS.map((o) => (
          <OptionCard key={o.value} title={o.title} description={o.description} selected={draft.activityLevel === o.value} onClick={() => update({ activityLevel: o.value })} />
        ))}
      </div>
    </Page>
  );
}

// ───────────────────────────── Composición corporal ─────────────────────────────

const MODES: { value: BodyFatMode; title: string; description: string; icon: IconName }[] = [
  { value: 'visual', title: 'Comparar siluetas', description: 'Elige la descripción que más se parece a ti.', icon: 'body' },
  { value: 'tape', title: 'Medidas con cinta', description: 'Cuello, cintura (y cadera). Fórmula de la Marina de EE. UU.', icon: 'resize' },
  { value: 'known', title: 'Ya conozco mi %', description: 'De una báscula, plicómetro o DEXA.', icon: 'chart' },
  { value: 'skip', title: 'Omitir por ahora', description: 'Usaremos Mifflin-St Jeor. Luego puedes analizar una foto en la pestaña Cuerpo.', icon: 'forward' },
];

export function BodyFat() {
  const { draft, update, updateBodyFatForm } = useOnboarding();
  const height = parseDecimal(draft.heightCm);
  const weight = parseDecimal(draft.weightKg);
  const result: ManualEstimateResult = useMemo(
    () =>
      draft.sex && draft.bodyFatMode !== 'skip'
        ? computeManualEstimate(draft.bodyFatMode, draft.bodyFatForm, draft.sex, height)
        : { value: null, error: null },
    [draft.sex, draft.bodyFatMode, draft.bodyFatForm, height],
  );
  const canContinue = draft.bodyFatMode === 'skip' || result.value !== null;
  const next = () => {
    update({ bodyFat: draft.bodyFatMode === 'skip' ? null : result.value });
    navigate('/onboarding/goal');
  };
  return (
    <Page footer={<Button label="Continuar" disabled={!canContinue} onClick={next} />}>
      <StepHeader step={3} title="Composición corporal" subtitle="Opcional. Con tu % de grasa calculamos tu masa magra y un gasto energético más preciso." />
      <div className="flex flex-col gap-2" role="radiogroup">
        {MODES.map((m) => (
          <OptionCard key={m.value} title={m.title} description={m.description} icon={m.icon} selected={draft.bodyFatMode === m.value} onClick={() => update({ bodyFatMode: m.value })} />
        ))}
      </div>
      {draft.sex && draft.bodyFatMode !== 'skip' ? (
        <ManualEstimateForm mode={draft.bodyFatMode} sex={draft.sex} form={draft.bodyFatForm} onChange={updateBodyFatForm} />
      ) : null}
      <EstimateResultCard result={result} weightKg={weight > 0 ? weight : null} />
    </Page>
  );
}

// ───────────────────────────── Objetivo ─────────────────────────────

const GOALS: { value: Goal; description: string; icon: IconName }[] = [
  { value: 'cut', description: 'Perder grasa con un déficit moderado (−0,5 % a −1 % de tu peso por semana).', icon: 'trend' },
  { value: 'maintain', description: 'Mantener tu peso y mejorar tu composición.', icon: 'minus' },
  { value: 'bulk', description: 'Ganar músculo con un superávit controlado (+0,25 % a +0,5 % por semana).', icon: 'plus' },
];

export function GoalStep() {
  const { draft, update, reset } = useOnboarding();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const input = useMemo(() => draftToInput(draft), [draft]);
  const plan = useMemo(() => {
    if (!input) return null;
    try {
      return previewPlan(input);
    } catch {
      return null;
    }
  }, [input]);

  const create = async () => {
    if (!input) return;
    setSaving(true);
    setError(null);
    try {
      await resilient(() => completeOnboarding(db, input, todayLocalISODate()));
      reset();
      navigate('/', { replace: true });
    } catch (e) {
      setError(describeError(e, 'No se pudo guardar tu plan.'));
      setSaving(false);
    }
  };

  return (
    <Page
      footer={
        <>
          {error ? <Notice tone="error" text={error} /> : null}
          <Button label="Crear mi plan" disabled={!plan} loading={saving} onClick={() => void create()} />
        </>
      }
    >
      <StepHeader step={4} title="¿Cuál es tu objetivo?" subtitle="Podrás cambiarlo cuando quieras desde Ajustes." />
      <div className="flex flex-col gap-2" role="radiogroup">
        {GOALS.map((g) => (
          <OptionCard key={g.value} title={GOAL_LABELS[g.value]} description={g.description} icon={g.icon} selected={draft.goal === g.value} onClick={() => update({ goal: g.value })} />
        ))}
      </div>
      {!input && draft.goal ? <Notice tone="warn" text="Faltan datos de los pasos anteriores. Vuelve atrás para completarlos." /> : null}
      {plan ? (
        <Card title="Tu plan inicial">
          <div className="flex items-end gap-2">
            <span className="text-4xl font-bold text-ink">{plan.targetKcal}</span>
            <span className="pb-1.5 text-base text-muted">kcal / día</span>
          </div>
          <MacroTargetsRow proteinG={plan.macros.proteinG} carbsG={plan.macros.carbsG} fatG={plan.macros.fatG} />
          <ul className="flex flex-col gap-2">
            {plan.explanation.map((line) => (
              <li key={line} className="text-sm leading-5 text-muted">• {line}</li>
            ))}
          </ul>
          {plan.macros.warnings.map((w) => (
            <Notice key={w} tone="warn" text={w} />
          ))}
        </Card>
      ) : null}
    </Page>
  );
}
