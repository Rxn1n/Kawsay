import { useLiveQuery } from 'dexie-react-hooks';
import { useMemo, useState } from 'react';

import { Button, Card, Loading, Notice, Page, Spinner } from '../components/ui';
import { todayLocalISODate } from '../core/dateUtils';
import { db } from '../db/db';
import { describeError, resilient } from '../db/resilience';
import { getLatestCalibration } from '../db/repositories';
import { EstimateResultCard, ManualEstimateForm } from '../features/body/ManualEstimateForm';
import { EMPTY_MANUAL_FORM, computeManualEstimate, type ManualForm, type ManualMode } from '../features/body/manualEstimate';
import { CameraCapture, type CapturedPhoto } from '../features/vision/CameraCapture';
import { ModelGate } from '../features/vision/ModelGate';
import { formatNumber } from '../lib/format';
import { goBack, navigate, useRoute } from '../router';
import { saveBodyEstimate } from '../services/bodyService';
import { loadPlanContext } from '../services/planService';
import { analyzeBodyPhoto, type BodyPhotoAnalysis } from '../services/vision/bodyAnalysis';
import type { GuideLine } from '../vision/poseSilhouette';

// ───────────────────────────── Métodos manuales ─────────────────────────────

const TITLES: Record<ManualMode, string> = { tape: 'Medidas con cinta', visual: 'Comparar siluetas', known: 'Valor conocido' };
const isMode = (v: unknown): v is ManualMode => v === 'tape' || v === 'visual' || v === 'known';

export function BodyManual() {
  const { query } = useRoute();
  const mode: ManualMode = isMode(query.get('mode')) ? (query.get('mode') as ManualMode) : 'tape';
  const today = todayLocalISODate();
  const ctx = useLiveQuery(() => loadPlanContext(db, today), [today]);
  const [form, setForm] = useState<ManualForm>(EMPTY_MANUAL_FORM);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const result = useMemo(
    () => (ctx ? computeManualEstimate(mode, form, ctx.profile.sex, ctx.profile.heightCm) : { value: null, error: null }),
    [ctx, mode, form],
  );

  if (ctx === undefined) return <Loading />;
  if (!ctx) {
    return (
      <Page title={TITLES[mode]}>
        <Notice tone="error" text="Completa tu perfil y registra tu peso primero." />
      </Page>
    );
  }

  const save = async () => {
    if (!result.value) return;
    setSaving(true);
    setError(null);
    try {
      const v = result.value;
      await resilient(() =>
        saveBodyEstimate(
          db,
          v.estimate,
          { neckCm: v.neckCm ?? null, waistCm: v.waistCm ?? null, hipCm: v.hipCm ?? null, knownSource: v.knownSource ?? null, visualReferenceId: v.visualReferenceId ?? null },
          today,
        ),
      );
      goBack('/body');
    } catch (e) {
      setError(describeError(e));
      setSaving(false);
    }
  };

  return (
    <Page
      title={TITLES[mode]}
      footer={
        <>
          {error ? <Notice tone="error" text={error} /> : null}
          <Button label="Guardar evaluación" disabled={!result.value} loading={saving} onClick={() => void save()} />
        </>
      }
    >
      <ManualEstimateForm mode={mode} sex={ctx.profile.sex} form={form} onChange={(p) => setForm((f) => ({ ...f, ...p }))} />
      {mode === 'tape' ? <Notice text="Si hoy también analizaste una foto, esta medición calibrará automáticamente tus próximas fotos." /> : null}
      <EstimateResultCard result={result} weightKg={ctx.weightKg} />
    </Page>
  );
}

// ───────────────────────────── Análisis por foto ─────────────────────────────

const CHECKLIST = [
  'Ropa ajustada (o deportiva) y pelo recogido si cubre el cuello.',
  'De pie, de frente, pies a la anchura de la cadera.',
  'Brazos separados del cuerpo unos 45°.',
  'Cuerpo completo en la foto, de la cabeza a los pies, sin cortar.',
  'Fondo despejado y buena luz. Teléfono a la altura de la cintura, a 2–3 m.',
  'Si estás solo, apoya el iPhone y usa el temporizador de 10 s.',
];

function GuideOverlay({ guides }: { guides: NonNullable<BodyPhotoAnalysis['silhouette']['guides']> }) {
  const line = (g: GuideLine, color: string) => (
    <line x1={g.left * 100} y1={g.y * 100} x2={g.right * 100} y2={g.y * 100} stroke={color} strokeWidth={3} vectorEffect="non-scaling-stroke" />
  );
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
      <rect x={0} y={guides.topY * 100} width={100} height={(guides.bottomY - guides.topY) * 100} fill="none" stroke="var(--color-muted)" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
      {line(guides.neck, 'var(--color-protein)')}
      {line(guides.waist, 'var(--color-carbs)')}
      {line(guides.hip, 'var(--color-fat)')}
    </svg>
  );
}

type Step = 'intro' | 'camera' | 'analyzing' | 'result';

export function BodyPhoto() {
  const today = todayLocalISODate();
  const data = useLiveQuery(async () => ({ ctx: await loadPlanContext(db, today), calibration: await getLatestCalibration(db) }), [today]);
  const [step, setStep] = useState<Step>('intro');
  const [photo, setPhoto] = useState<CapturedPhoto | null>(null);
  const [analysis, setAnalysis] = useState<BodyPhotoAnalysis | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  if (!data) return <Loading />;
  const { ctx, calibration } = data;
  if (!ctx) {
    return (
      <Page title="Análisis por foto">
        <Notice tone="error" text="Completa tu perfil y registra tu peso primero." />
      </Page>
    );
  }

  const analyze = async (p: CapturedPhoto) => {
    setPhoto(p);
    setStep('analyzing');
    setError(null);
    try {
      setAnalysis(await analyzeBodyPhoto(db, p.canvas, { sex: ctx.profile.sex, heightCm: ctx.profile.heightCm }, calibration));
      setStep('result');
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo analizar la foto.');
      setStep('camera');
    }
  };

  // La foto solo existe en memoria: se descarta al repetir o al salir.
  const discard = () => {
    setPhoto(null);
    setAnalysis(null);
  };

  const save = async () => {
    if (!analysis?.estimate) return;
    setSaving(true);
    setError(null);
    try {
      const { circumferences, ...estimate } = analysis.estimate;
      await resilient(() =>
        saveBodyEstimate(
          db,
          estimate,
          { neckCm: circumferences.neckCm, waistCm: circumferences.waistCm, hipCm: circumferences.hipCm, notes: 'Estimación por foto (circunferencias aproximadas)' },
          today,
        ),
      );
      discard();
      goBack('/body');
    } catch (e) {
      setError(describeError(e));
      setSaving(false);
    }
  };

  return (
    <Page title="Análisis por foto">
      <ModelGate model="pose">
        {step === 'intro' ? (
          <div className="flex flex-col gap-4">
            <Card title="Antes de la foto">
              <ul className="flex flex-col gap-1.5">
                {CHECKLIST.map((c) => (
                  <li key={c} className="text-sm leading-5 text-ink">• {c}</li>
                ))}
              </ul>
            </Card>
            <Notice text="La foto se analiza en tu teléfono con MediaPipe y no se guarda ni se envía. Solo se guardan las medidas estimadas." />
            {calibration ? (
              <Notice tone="success" text="Usaremos tu calibración con cinta para afinar la estimación." />
            ) : (
              <Notice text="Consejo: mide también cuello y cintura con cinta el mismo día. Así calibramos tus próximas fotos." />
            )}
            <Button label="Abrir cámara" icon="camera" onClick={() => setStep('camera')} />
          </div>
        ) : null}

        {step === 'camera' ? (
          <div className="flex flex-col gap-3">
            <CameraCapture
              onCaptured={(p) => void analyze(p)}
              timers={[0, 5, 10]}
              hint="Colócate dentro del marco, de la cabeza a los pies."
              aspect="9 / 16"
              maxSide={960}
              overlay={
                <div className="flex h-full items-center justify-center">
                  <div className="h-[88%] w-[55%] rounded-[80px] border-2 border-dashed border-accent" />
                </div>
              }
            />
            {error ? <Notice tone="error" text={error} /> : null}
          </div>
        ) : null}

        {step === 'analyzing' ? (
          <div className="flex flex-col items-center gap-3 py-16">
            <Spinner />
            <p className="text-sm text-muted">Detectando tu silueta en el teléfono…</p>
            <p className="text-xs text-muted">La primera vez puede tardar unos segundos mientras se carga el modelo.</p>
          </div>
        ) : null}

        {step === 'result' && photo && analysis ? (
          <div className="flex flex-col gap-4">
            <div className="relative overflow-hidden rounded-2xl bg-black" style={{ aspectRatio: `${photo.canvas.width} / ${photo.canvas.height}` }}>
              <img src={photo.previewUrl} alt="Tu foto con las líneas de medición" className="h-full w-full object-cover" />
              {analysis.silhouette.guides ? <GuideOverlay guides={analysis.silhouette.guides} /> : null}
            </div>
            <p className="text-center text-xs text-muted">
              Líneas: <span className="text-protein">cuello</span> · <span className="text-carbs">cintura</span> · <span className="text-fat">cadera</span>
            </p>
            {analysis.silhouette.issues.map((i) => (
              <Notice key={i.code} tone="warn" text={i.message} />
            ))}
            {analysis.error ? <Notice tone="error" text={analysis.error} /> : null}
            {analysis.estimate ? (
              <Card title="Estimación por foto">
                <div className="flex items-end gap-2">
                  <span className="text-4xl font-bold text-accent">{formatNumber(analysis.estimate.bodyFatPct, 1)} %</span>
                  <span className="pb-1.5 text-sm text-muted">
                    rango {formatNumber(analysis.estimate.lowPct, 1)}–{formatNumber(analysis.estimate.highPct, 1)} %
                  </span>
                </div>
                <p className="text-sm text-ink">
                  Circunferencias aproximadas: cuello {formatNumber(analysis.estimate.circumferences.neckCm, 1)} · cintura{' '}
                  {formatNumber(analysis.estimate.circumferences.waistCm, 1)}
                  {analysis.estimate.circumferences.hipCm ? ` · cadera ${formatNumber(analysis.estimate.circumferences.hipCm, 1)}` : ''} cm
                </p>
                <p className="text-xs leading-4 text-muted">
                  Una foto frontal no ve la profundidad del cuerpo, por eso el rango es amplio (±{formatNumber(analysis.estimate.uncertaintyPct, 1)} puntos).
                  {calibration ? ' Calibrada con tus medidas de cinta.' : ' Una medición con cinta lo reduce.'}
                </p>
                <Button label="Guardar evaluación" loading={saving} onClick={() => void save()} />
              </Card>
            ) : null}
            <Button
              label="Repetir foto"
              variant="secondary"
              icon="refresh"
              onClick={() => {
                discard();
                setStep('camera');
              }}
            />
            <Button label="Usar medidas con cinta" variant="ghost" onClick={() => navigate('/body/manual?mode=tape', { replace: true })} />
          </div>
        ) : null}
      </ModelGate>
    </Page>
  );
}
