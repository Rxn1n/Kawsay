import { diffInDays } from '../../core/dateUtils';
import type { BodyAssessment } from '../../db/models';

export const metrics = { waistCm: 'Cintura', hipCm: 'Cadera', neckCm: 'Cuello' };
export type Metric = keyof typeof metrics;
export const methods = {
  tape: 'Cinta',
  legacy: 'Foto anterior a 0.7',
  front: 'Frente',
  dual: 'Frente y perfil',
  frontTape: 'Frente con ajuste',
  dualTape: 'Frente y perfil con ajuste',
};
export type Method = keyof typeof methods;
export type Reading = Pick<BodyAssessment, 'date' | 'id' | 'method' | 'scan' | Metric>;

export function methodOf(row: Reading): Method | null {
  if (row.method === 'navy') return 'tape';
  if (row.method !== 'photo') return null;
  if (!row.scan) return 'legacy';
  if (row.scan.sideCoverage) return row.scan.calibrated ? 'dualTape' : 'dual';
  return row.scan.calibrated ? 'frontTape' : 'front';
}

export function trend(rows: Reading[], today: string, days: number, method: Method, metric: Metric) {
  const byDate = new Map<string, { date: string; id: number; value: number }>();
  for (const row of rows) {
    const value = row[metric];
    if (value == null || !Number.isFinite(value) || value <= 0 || methodOf(row) !== method) continue;
    const age = diffInDays(row.date, today);
    if (age < 0 || (days > 0 && age >= days)) continue;
    const prior = byDate.get(row.date);
    if (!prior || row.id > prior.id) byDate.set(row.date, { date: row.date, id: row.id, value });
  }
  return [...byDate.values()].sort((a, b) => a.date.localeCompare(b.date));
}
