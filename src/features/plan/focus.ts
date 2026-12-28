import type { Focus } from '../../db/models';

export const FOCUS = {
  strength: { label: 'Fuerza y desarrollo muscular', description: 'Observa tu progreso en ejercicios, energía y recuperación entre sesiones.' },
  agility: { label: 'Agilidad y velocidad', description: 'Prioriza coordinación, técnica y cómo te sientes al entrenar.' },
  energy: { label: 'Energía y recuperación', description: 'Mantén comidas regulares, hidratación y tiempo para descansar.' },
} satisfies Record<Focus, { label: string; description: string }>;

export const FOCUS_KEYS = Object.keys(FOCUS) as Focus[];
export const TEEN_NOTE = 'Durante el crecimiento, estas metas son de rendimiento. Para cambios de composición corporal, consulta con un profesional de nutrición pediátrica o deportiva.';
