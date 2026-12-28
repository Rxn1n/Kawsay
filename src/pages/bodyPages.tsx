import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useMemo, useState } from 'react';

import { Button, Card, Loading, Notice, Page, Pill, Spinner, TextField, NumberField } from '../components/ui';
import { BodyFatScale } from '../features/body/BodyInsightsCards';
import { parseDecimal } from '../lib/nutrition';
import { bodyFatBand } from '../features/body/insights';
import { todayLocalISODate } from '../core/dateUtils';
import { db } from '../db/db';
import { describeError } from '../db/resilience';
import { getLatestCalibration } from '../db/repositories';
import { EstimateResultCard, ManualEstimateForm } from '../features/body/ManualEstimateForm';
import { EMPTY_MANUAL_FORM, computeManualEstimate, type ManualForm, type ManualMode } from '../features/body/manualEstimate';
import { CameraCapture, type CapturedPhoto } from '../features/vision/CameraCapture';
import { ModelGate } from '../features/vision/ModelGate';
import { formatNumber } from '../lib/format';
import { goBack, navigate, useRoute } from '../router';
import { saveBodyEstimate } from '../services/bodyService';
import { loadPlanContext } from '../services/planService';
import { metrics } from '../features/body/trend';
import { assessScan, type ScanInfo } from '../core/scan';
import { analyzeBodyPhoto } from '../services/vision/bodyAnalysis';
import { releaseVisionModel } from '../services/vision/mediapipe';
import type { GuideLine, SilhouetteResult } from '../vision/poseSilhouette';

// ───────────────────────────── Métodos manuales ─────────────────────────────

const TITLES: Record<ManualMode, string> = { tape: 'Medidas con cinta', visual: 'Comparar siluetas', known: 'Valor conocido' };
const isMode = (v: unknown): v is ManualMode => v === 'tape' || v === 'visual' || v === 'known';

function useRecord(today: string) {
  const [date, setDate] = useState(today);
  const [notes, setNotes] = useState('');
  const [weight, setWeight] = useState('');
  const [activate, setActivate] = useState(true);
  return {
    extras: { measuredOn: date, measuredWeight: weight ? parseDecimal(weight) : undefined, notes, activate },
    fields: <Card title="Datos del registro" subtitle="Puedes guardar varias evaluaciones de un mismo día.">
      <label className="flex flex-col gap-1 text-sm text-ink">Fecha de la medición
        <input type="date" className="rounded-xl bg-elevated p-3" max={today} value={date}
          onChange={e => { setDate(e.target.value); setActivate(e.target.value === today); setWeight(''); }} />
      </label>
      <NumberField label="Peso de esa fecha (opcional)" value={weight} onChange={setWeight} suffix="kg" hint="Si lo omites, se usa el último peso registrado hasta esa fecha." />
      <TextField label="Nota (opcional)" value={notes} onChange={s => setNotes(s.slice(0, 300))} placeholder="Ej. Control con cinta" />
      <label className="flex items-center gap-2 text-sm text-ink"><input type="checkbox" checked={activate}
        onChange={e => setActivate(e.target.checked)} /> Usar como referencia activa</label>
    </Card>,
  };
}

export function BodyManual() {
  const { query } = useRoute();
  const mode: ManualMode = isMode(query.get('mode')) ? (query.get('mode') as ManualMode) : 'tape';
  const today = todayLocalISODate();
  const record = useRecord(today);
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

  const entered = record.extras.measuredWeight;
  const previewWeight = entered === undefined
    ? (record.extras.measuredOn === today ? ctx.weightKg : null)
    : (entered >= 30 && entered <= 350 ? entered : null);

  const save = async () => {
    if (!result.value) return;
    setSaving(true);
    setError(null);
    try {
      const v = result.value;
      await saveBodyEstimate(
        db,
        v.estimate,
        { ...record.extras, neckCm: v.neckCm ?? null, waistCm: v.waistCm ?? null, hipCm: v.hipCm ?? null, knownSource: v.knownSource ?? null, visualReferenceId: v.visualReferenceId ?? null },
        today,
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
      {mode === 'tape' ? <Notice text="Para calibrar, guarda primero la foto y luego la cinta. Se usa la foto de fecha más cercana (máximo un día). En caso de empate, la última que guardaste. El ajuste se aplica a futuras capturas del mismo tipo." /> : null}
      {record.fields}
      <EstimateResultCard result={result} weightKg={previewWeight} />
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

function GuideOverlay({ guides }: { guides: NonNullable<SilhouetteResult['guides']> }) {
  const line = (g: GuideLine, color: string) => (
    <line x1={g.left * 100} y1={g.y * 100} x2={g.right * 100} y2={g.y * 100} stroke={color} strokeWidth={3} vectorEffect="non-scaling-stroke" />
  );
  return (
    <svg viewBox="0 0 100 100" preserveAspectRatio="none" className="pointer-events-none absolute inset-0 h-full w-full">
      <rect x={0} y={guides.topY * 100} width={100} height={(guides.bottomY - guides.topY) * 100} fill="none" stroke="var(--color-muted)" strokeDasharray="2 2" vectorEffect="non-scaling-stroke" />
      {guides.neck && line(guides.neck, 'var(--color-protein)')}
      {line(guides.waist, 'var(--color-carbs)')}
      {line(guides.hip, 'var(--color-fat)')}
    </svg>
  );
}

function ScanMeasures({ scan, values }: {
  scan: ScanInfo;
  values: Pick<ScanInfo, 'waistCm' | 'hipCm' | 'neckCm'>;
}) {
  return (
    <dl className="divide-y divide-line rounded-2xl bg-elevated px-3">
      {(['neckCm', 'waistCm', 'hipCm'] as const).map(key => {
        const value = values[key];
        const raw = scan[key];
        if (value == null || raw == null) return null;
        return <div key={key} className="flex items-center justify-between gap-2 py-3">
          <dt className="text-sm text-ink">{metrics[key]}
            <span className="block text-xs text-muted">{scan.sideCoverage && key !== 'neckCm' ? 'Frente y perfil' : 'Solo frontal'}</span>
          </dt>
          <dd className="text-right text-sm font-semibold tabular-nums text-ink">≈ {formatNumber(value, 1)} cm
            {value !== raw && <span className="block text-xs font-normal text-muted">Sin ajuste · {formatNumber(raw, 1)} cm</span>}
          </dd>
        </div>;
      })}
    </dl>
  );
}

type Step = 'intro' | 'camera' | 'analyzing' | 'result';

export function BodyPhoto() {
  const today = todayLocalISODate();
  const record = useRecord(today);
  const data = useLiveQuery(async () => ({ ctx: await loadPlanContext(db, today), frontCal: await getLatestCalibration(db), dualCal: await getLatestCalibration(db, 'dual') }), [today]);
  const [step, setStep] = useState<Step>('intro');
  const [photo, setPhoto] = useState<CapturedPhoto | null>(null);
  const [front, setFront] = useState<SilhouetteResult | null>(null);
  const [side, setSide] = useState<SilhouetteResult | null>(null);
  const [lateral, setLateral] = useState(false);
  const [useTape, setUseTape] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  // Libera la memoria del modelo de pose al salir (importante en iPhone).
  useEffect(() => () => releaseVisionModel('pose'), []);

  if (!data) return <Loading />;
  const { ctx, frontCal, dualCal } = data;
  const calibration = lateral ? dualCal : frontCal;
  const current = lateral ? side : front;
  const analysis = ctx && front && current ? assessScan(ctx.profile, front, side, useTape ? calibration : null) : null;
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
      const result = await analyzeBodyPhoto(db, p.canvas, ctx.profile.sex, lateral ? front?.measurements ?? undefined : undefined);
      if (lateral) setSide(result);
      else setFront(result);
    } catch (e) {
      // Sin persona detectable o error del modelo: ofrecemos repetir o usar la cinta.
      if (lateral) setSide(null);
      else setFront(null);
      setError(describeError(e, 'No se pudo analizar la foto.'));
    }
    setStep('result');
  };

  // La foto solo existe en memoria: se descarta al repetir o al salir.
  const capture = (useSide: boolean) => {
    setLateral(useSide);
    setPhoto(null);
    setSide(null);
    setError(null);
    if (!useSide) setFront(null);
    setStep('camera');
  };
  const keepFront = () => {
    setLateral(false);
    setPhoto(null);
    setSide(null);
    setError(null);
    setStep('result');
  };

  const save = async () => {
    if (!analysis?.estimate) return;
    setSaving(true);
    setError(null);
    try {
      const { circumferences, ...estimate } = analysis.estimate;
      await saveBodyEstimate(
        db,
        estimate,
        { ...record.extras, scan: analysis.scan, neckCm: circumferences.neckCm, waistCm: circumferences.waistCm, hipCm: circumferences.hipCm },
        today,
      );
      setPhoto(null);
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
            <Notice text="La foto se analiza en tu teléfono con MediaPipe y no se guarda ni se envía. Se guardan las medidas y los datos de encuadre al confirmar." />
            <Notice text="Empieza de frente. Después puedes añadir un perfil para estimar la profundidad de cintura y cadera. Usa la misma ropa y posición de cámara." />
            <Button label="Empezar de frente" icon="camera" onClick={() => capture(false)} />
          </div>
        ) : null}

        {step === 'camera' ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm font-semibold text-ink">{lateral ? '2 · Perfil opcional' : '1 · Vista frontal'}</p>
            {lateral && <Notice text="Gira 90° sin mover el teléfono. Cruza los brazos sobre el pecho y deja visibles la cabeza y los pies." />}
            <CameraCapture
              onCaptured={(p) => void analyze(p)}
              timers={[0, 5, 10]}
              hint={lateral ? "De perfil, con los brazos sobre el pecho." : "De frente, con los brazos separados."}
              aspect="9 / 16"
              maxSide={960}
              overlay={
                <div className="flex h-full items-center justify-center">
                  <div className="h-[88%] w-[55%] rounded-[80px] border-2 border-dashed border-accent" />
                </div>
              }
            />
            {lateral && <Button label="Volver a la frontal" variant="secondary" onClick={keepFront} />}
          </div>
        ) : null}

        {step === 'analyzing' ? (
          <div className="flex flex-col items-center gap-3 py-16">
            <Spinner />
            <p className="text-sm text-muted">Detectando tu silueta en el teléfono…</p>
            <p className="text-xs text-muted">La primera vez puede tardar unos segundos mientras se carga el modelo.</p>
          </div>
        ) : null}

        {step === 'result' ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-center justify-between text-sm font-semibold text-ink">
              <span>{lateral ? '2 · Perfil' : '1 · Frente'}</span>
              <span aria-live="polite" className={current?.ok ? 'text-accent' : 'text-muted'}>
                {current?.ok ? 'Encuadre aceptado' : 'Repetir captura'}
              </span>
            </div>
            {photo && <div className="relative mx-auto w-2/3 overflow-hidden rounded-3xl bg-black" style={{ aspectRatio: `${photo.canvas.width} / ${photo.canvas.height}` }}>
              <img src={photo.previewUrl} alt="Tu foto con las líneas de medición" className="h-full w-full object-cover" />
              {current?.guides ? <GuideOverlay guides={current.guides} /> : null}
            </div>}
            {photo && current?.guides ? (
              <p className="text-center text-xs text-muted">
                {!lateral && <span className="text-protein">Cuello · </span>}<span className="text-carbs">cintura</span> · <span className="text-fat">cadera</span>
              </p>
            ) : null}
            {current?.issues.map((i) => (
              <Notice key={i.code} tone="warn" text={i.message} />
            ))}
            {analysis?.error ? <Notice tone="error" text={analysis.error} /> : null}
            {current?.ok && <p className="text-xs leading-5 text-muted">
              Altura ocupada en la imagen · Frente {front?.measurements?.coverage} %
              {lateral && <> · Perfil {side?.measurements?.coverage} %</>}. Este dato describe el encuadre, no la precisión.
            </p>}
            {!saving && !lateral && front?.ok && <Button label="Añadir vista de perfil" icon="camera" variant="secondary" onClick={() => capture(true)} />}
            {!saving && lateral && <Button label="Usar solo la frontal" variant="secondary" onClick={keepFront} />}
            {current?.ok && calibration && <label className="flex items-center gap-2 text-sm text-ink">
              <input type="checkbox" checked={useTape} disabled={saving} onChange={e => setUseTape(e.target.checked)} />
              Aplicar calibración con cinta para {lateral ? 'dos vistas' : 'la frontal'}
            </label>}
            {analysis?.estimate ? (
              <Card title={lateral ? "Frente y perfil" : "Solo frontal"} emoji="📸" tone="accent" right={ctx.age >= 18 && <Pill tone={bodyFatBand(analysis.estimate.bodyFatPct, ctx.profile.sex).tone} text={bodyFatBand(analysis.estimate.bodyFatPct, ctx.profile.sex).label} />}>
                <ScanMeasures scan={analysis.scan} values={analysis.estimate.circumferences} />
                <details open={ctx.age >= 18}>
                  <summary className="py-1 text-sm font-semibold text-ink">Estimación experimental de grasa corporal</summary>
                  <div className="flex flex-wrap items-end gap-2">
                      <span className="text-4xl font-bold text-accent">{formatNumber(analysis.estimate.bodyFatPct, 1)} %</span>
                      <span className="pb-1.5 text-sm text-muted">
                        rango {formatNumber(analysis.estimate.lowPct, 1)}–{formatNumber(analysis.estimate.highPct, 1)} %
                      </span>
                  </div>
                  {ctx.age >= 18 && <BodyFatScale pct={analysis.estimate.bodyFatPct} sex={ctx.profile.sex} low={analysis.estimate.lowPct} high={analysis.estimate.highPct} />}
                </details>
                <p className="text-xs leading-4 text-muted">
                  {lateral ? 'Se usa el perfil para la profundidad de cintura y cadera.' : 'La profundidad se aproxima con proporciones generales.'}
                  {' '}{analysis.scan.calibrated ? 'Ajuste con cinta aplicado.' : 'Sin ajuste. Puedes guardar y medir con cinta en Cuerpo para calibrar futuras capturas.'}
                  {' '}El rango es orientativo. Este método experimental no se ha validado para estimar tu composición individual.
                </p>
                {record.fields}
                <Button label="Guardar registro" loading={saving} onClick={() => void save()} />
              </Card>
            ) : null}
            {error ? <Notice tone="error" text={error} /> : null}
            <Button
              label={lateral ? "Repetir perfil" : "Repetir frontal"}
              variant="secondary"
              disabled={saving}
              icon="refresh"
              onClick={() => capture(lateral)}
            />
            {lateral && <Button label="Empezar de nuevo" variant="ghost" disabled={saving} onClick={() => capture(false)} />}
            <div className="grid grid-cols-2 gap-2">
              <Button label="Comparar siluetas" variant="ghost" compact disabled={saving} onClick={() => navigate('/body/manual?mode=visual', { replace: true })} />
              <Button label="Medir con cinta" variant="ghost" compact disabled={saving} onClick={() => navigate('/body/manual?mode=tape', { replace: true })} />
            </div>
          </div>
        ) : null}
      </ModelGate>
    </Page>
  );
}
