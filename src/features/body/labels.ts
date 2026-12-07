import type { AssessmentMethod } from '../../db/models';

export const METHOD_LABELS: Record<AssessmentMethod, string> = {
  photo: 'Foto (IA local)',
  visual_reference: 'Siluetas',
  navy: 'Cinta métrica',
  known_value: 'Valor conocido',
  combined: 'Combinación',
  bmi_estimate: 'Estimación por IMC',
};
