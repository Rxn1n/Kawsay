import { Card, Chip, Notice, NumberField, OptionCard } from '../../components/ui';
import { KNOWN_SOURCE_LABELS, bodyComposition, visualReferencesFor } from '../../core/anthropometry';
import type { BiologicalSex, KnownBodyFatSource } from '../../core/types';
import { formatNumber } from '../../lib/format';
import type { ManualEstimateResult, ManualForm, ManualMode } from './manualEstimate';

const KNOWN_SOURCES = Object.keys(KNOWN_SOURCE_LABELS) as KnownBodyFatSource[];

interface ManualEstimateFormProps {
  mode: ManualMode;
  sex: BiologicalSex;
  form: ManualForm;
  onChange: (patch: Partial<ManualForm>) => void;
}

/** Formulario de los tres métodos manuales (siluetas, cinta, valor conocido). */
export function ManualEstimateForm({ mode, sex, form, onChange }: ManualEstimateFormProps) {
  if (mode === 'visual') {
    return (
      <Card title="¿Cuál se parece más a ti?">
        {visualReferencesFor(sex).map((r) => (
          <OptionCard key={r.id} title={r.label} description={r.cues} selected={form.visualId === r.id} onClick={() => onChange({ visualId: r.id })} />
        ))}
      </Card>
    );
  }
  if (mode === 'tape') {
    return (
      <Card title="Tus medidas">
        <Notice text="Usa una cinta flexible sin apretar, por la mañana. Cuello: justo debajo de la nuez. Cintura: hombres a la altura del ombligo; mujeres en la parte más estrecha. Cadera: la parte más ancha de los glúteos." />
        <NumberField label="Cuello" value={form.neck} onChange={(neck) => onChange({ neck })} suffix="cm" placeholder="38" />
        <NumberField label="Cintura" value={form.waist} onChange={(waist) => onChange({ waist })} suffix="cm" placeholder="85" />
        <NumberField
          label={sex === 'female' ? 'Cadera' : 'Cadera (opcional)'}
          value={form.hip}
          onChange={(hip) => onChange({ hip })}
          suffix="cm"
          placeholder="98"
          hint={sex === 'male' ? 'No la usa la fórmula en hombres, pero mejora la calibración de las fotos.' : undefined}
        />
      </Card>
    );
  }
  return (
    <Card title="Tu % de grasa">
      <NumberField label="Porcentaje de grasa corporal" value={form.knownValue} onChange={(knownValue) => onChange({ knownValue })} suffix="%" placeholder="18" />
      <p className="text-sm font-medium text-muted">¿De dónde viene el dato?</p>
      <div className="flex flex-wrap gap-2">
        {KNOWN_SOURCES.map((s) => (
          <Chip key={s} label={KNOWN_SOURCE_LABELS[s]} selected={form.knownSource === s} onClick={() => onChange({ knownSource: s })} />
        ))}
      </div>
    </Card>
  );
}

/** Resultado: % graso, rango y masa magra. */
export function EstimateResultCard({ result, weightKg }: { result: ManualEstimateResult; weightKg: number | null }) {
  if (result.error) return <Notice tone="error" text={result.error} />;
  if (!result.value) return null;
  const e = result.value.estimate;
  const comp = weightKg && weightKg > 0 ? bodyComposition(weightKg, e.bodyFatPct, { lowPct: e.lowPct, highPct: e.highPct }) : null;
  return (
    <Card title="Resultado">
      <div className="flex items-end gap-2">
        <span className="text-4xl font-bold text-accent">{formatNumber(e.bodyFatPct, 1)} %</span>
        <span className="pb-1.5 text-sm text-muted">rango {formatNumber(e.lowPct, 1)}–{formatNumber(e.highPct, 1)} %</span>
      </div>
      {comp ? (
        <p className="text-sm text-ink">
          Masa magra ≈ {formatNumber(comp.leanMassKg, 1)} kg ({formatNumber(comp.leanMassRangeKg.min, 1)}–{formatNumber(comp.leanMassRangeKg.max, 1)}) · Masa grasa ≈{' '}
          {formatNumber(comp.fatMassKg, 1)} kg
        </p>
      ) : null}
    </Card>
  );
}
