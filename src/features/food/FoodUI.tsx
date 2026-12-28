import { CATEGORY_PICKER_ORDER, DISH_CATEGORIES, type DishCategoryKey } from '../../data/dishCategories';
import { Icon } from '../../components/Icon';
import type { Food } from '../../db/models';
import { formatNumber } from '../../lib/format';

const BASIC_EMOJI: Record<string, string> = {
  proteinas: '🍗',
  cereales: '🌾',
  frutas: '🍎',
  tuberculos: '🥔',
  legumbres: '🫘',
  lacteos: '🥛',
  grasas: '🥑',
  verduras: '🥦',
  personal: '⭐',
};

export function foodEmoji(food: Pick<Food, 'category' | 'source'>): string {
  if (food.category && food.category in DISH_CATEGORIES) return DISH_CATEGORIES[food.category as DishCategoryKey].emoji;
  if (food.category && BASIC_EMOJI[food.category]) return BASIC_EMOJI[food.category]!;
  if (food.source === 'open_food_facts') return '🥫';
  if (food.source === 'user') return '⭐';
  return '🍽️';
}

/** Fila de alimento: emoji, nombre, calorías de la porción típica y favorito. */
export function FoodRow({ food, onOpen, onToggleFavorite }: { food: Food; onOpen: () => void; onToggleFavorite?: () => void }) {
  const serving = food.defaultServingG;
  const kcal = Math.round((food.kcal100g * serving) / 100);
  const portion = food.portions.find((p) => p.grams === serving)?.label;
  return (
    <li className="flex items-center gap-3 py-2.5">
      <button type="button" className="tap flex min-w-0 flex-1 items-center gap-3 text-left" onClick={onOpen}>
        <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-elevated text-2xl" aria-hidden>
          {foodEmoji(food)}
        </span>
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="text-[15px] font-medium leading-5 text-ink">{food.name}</span>
          <span className="mt-0.5 text-xs text-muted">
            {kcal} kcal · {portion ?? `${formatNumber(serving)} g`}
            {food.brand ? ` · ${food.brand}` : ''}
          </span>
        </span>
      </button>
      {onToggleFavorite ? (
        <button
          type="button"
          onClick={onToggleFavorite}
          className={`tap -mr-2 grid size-11 shrink-0 place-items-center ${food.isFavorite ? 'text-warn' : 'text-muted'}`}
          aria-label={(food.isFavorite ? 'Quitar de favoritos · ' : 'Añadir a favoritos · ') + food.name}
          aria-pressed={food.isFavorite}
        >
          <Icon name="star" size={20} filled={food.isFavorite} />
        </button>
      ) : null}
    </li>
  );
}

/** Cuadrícula de tipos de comida con emoji (para explorar o estimar). */
export function CategoryGrid({ onPick, selected, compact = false }: { onPick: (key: DishCategoryKey) => void; selected?: DishCategoryKey | null; compact?: boolean }) {
  return (
    <div className={`grid gap-2 ${compact ? 'grid-cols-3 min-[400px]:grid-cols-4' : 'grid-cols-3'}`}>
      {CATEGORY_PICKER_ORDER.map((key) => {
        const c = DISH_CATEGORIES[key];
        const active = selected === key;
        return (
          <button
            key={key}
            type="button"
            onClick={() => onPick(key)}
            aria-pressed={active}
            className={`tap flex flex-col items-center gap-1 rounded-2xl border px-1 py-2.5 text-center transition-transform active:scale-95 ${active ? 'border-accent bg-accent/15' : 'border-line/70 bg-card'}`}
          >
            <span className="text-2xl" aria-hidden>{c.emoji}</span>
            <span className="text-[11px] leading-tight text-ink">{c.label}</span>
          </button>
        );
      })}
    </div>
  );
}

/** Indicador de confianza del reconocimiento. */
export function ConfidenceMeter({ score, ambiguous }: { score: number; ambiguous?: boolean }) {
  if (ambiguous) return <span className="text-xs text-sun">Por confirmar</span>;
  const level = score >= 0.35 ? 3 : score >= 0.12 ? 2 : 1;
  const label = level === 3 ? 'Señal alta' : level === 2 ? 'Señal media' : 'Señal baja';
  const color = level === 3 ? 'bg-accent' : level === 2 ? 'bg-sun' : 'bg-muted';
  return (
    <span className="flex items-center gap-1.5 text-[11px] text-muted" title="Puntuación del modelo. Confirma siempre el plato.">
      <span className="flex gap-0.5" aria-hidden>
        {[1, 2, 3].map((i) => (
          <span key={i} className={`h-2.5 w-1.5 rounded-full ${i <= level ? color : 'bg-line'}`} />
        ))}
      </span>
      {label}
    </span>
  );
}
