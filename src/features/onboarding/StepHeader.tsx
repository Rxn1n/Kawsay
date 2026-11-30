import { Icon } from '../../components/Icon';
import { goBack } from '../../router';

export const ONBOARDING_STEPS = 4;

export function StepHeader({ step, title, subtitle }: { step: number; title: string; subtitle?: string }) {
  return (
    <div className="flex flex-col gap-4 pb-1">
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => goBack('/onboarding')} className="tap -ml-1 p-1 text-ink" aria-label="Volver">
          <Icon name="back" />
        </button>
        <div className="flex flex-1 gap-1.5" aria-label={`Paso ${step} de ${ONBOARDING_STEPS}`}>
          {Array.from({ length: ONBOARDING_STEPS }, (_, i) => (
            <div key={i} className={`h-1.5 flex-1 rounded-full ${i < step ? 'bg-accent' : 'bg-line'}`} />
          ))}
        </div>
      </div>
      <h1 className="text-2xl font-bold text-ink">{title}</h1>
      {subtitle ? <p className="text-base leading-6 text-muted">{subtitle}</p> : null}
    </div>
  );
}
