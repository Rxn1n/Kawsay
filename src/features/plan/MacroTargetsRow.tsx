import { formatNumber } from '../../lib/format';

const ITEMS = [
  { key: 'proteinG', label: 'Proteína', color: 'var(--color-protein)' },
  { key: 'carbsG', label: 'Carbohidratos', color: 'var(--color-carbs)' },
  { key: 'fatG', label: 'Grasas', color: 'var(--color-fat)' },
] as const;

/** Tres columnas con los gramos de cada macronutriente. */
export function MacroTargetsRow(props: { proteinG: number; carbsG: number; fatG: number }) {
  return (
    <div className="grid grid-cols-3 gap-2">
      {ITEMS.map((item) => (
        <div key={item.key} className="flex flex-col items-center gap-1 rounded-xl bg-elevated py-3">
          <span className="h-1.5 w-8 rounded-full" style={{ backgroundColor: item.color }} />
          <span className="text-xl font-bold text-ink">{formatNumber(props[item.key], Number.isInteger(props[item.key]) ? 0 : 1)} g</span>
          <span className="text-xs text-muted">{item.label}</span>
        </div>
      ))}
    </div>
  );
}
