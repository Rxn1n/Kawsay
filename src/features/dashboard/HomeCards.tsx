import type { ReactNode } from 'react';

import { Icon, type IconName } from '../../components/Icon';
import { Card, Pill, confirmAction } from '../../components/ui';
import { parseISODate } from '../../core/dateUtils';
import type { ISODate } from '../../core/types';
import { db } from '../../db/db';
import type { Meal, MealType } from '../../db/models';
import { deleteMeal } from '../../db/repositories';
import { describeError, resilient } from '../../db/resilience';
import { formatNumber } from '../../lib/format';
import { MEAL_TYPES, MEAL_TYPE_LABELS } from '../../lib/nutrition';
import { navigate, to } from '../../router';

// ───────────────────────────── Saludo ─────────────────────────────

export function greeting(now: Date = new Date()): string {
  const h = now.getHours();
  if (h < 5) return 'Buenas noches';
  if (h < 12) return 'Buenos días';
  if (h < 19) return 'Buenas tardes';
  return 'Buenas noches';
}

// ───────────────────────────── Resumen del día ─────────────────────────────

interface Macros {
  proteinG: number;
  carbsG: number;
  fatG: number;
}

function Ring({ value, size, stroke, color, children }: { value: number; size: number; stroke: number; color: string; children?: ReactNode }) {
  const r = (size - stroke) / 2;
  const c = 2 * Math.PI * r;
  const pct = Math.max(0, Math.min(1, Number.isFinite(value) ? value : 0));
  return (
    <div className="relative flex shrink-0 items-center justify-center" style={{ width: size, height: size }}>
      <svg width={size} height={size} className="absolute -rotate-90" aria-hidden>
        <circle cx={size / 2} cy={size / 2} r={r} stroke="var(--color-line)" strokeOpacity={0.7} strokeWidth={stroke} fill="none" />
        <circle
          cx={size / 2}
          cy={size / 2}
          r={r}
          stroke={color}
          strokeWidth={stroke}
          strokeDasharray={`${c} ${c}`}
          strokeDashoffset={c * (1 - pct)}
          strokeLinecap="round"
          fill="none"
          style={{ transition: 'stroke-dashoffset 600ms cubic-bezier(0.2, 0.8, 0.2, 1)' }}
        />
      </svg>
      {children}
    </div>
  );
}

const MACROS = [
  { key: 'proteinG', label: 'Proteína', color: 'var(--color-protein)' },
  { key: 'carbsG', label: 'Carbos', color: 'var(--color-carbs)' },
  { key: 'fatG', label: 'Grasas', color: 'var(--color-fat)' },
] as const;

export function DaySummaryCard({ consumedKcal, targetKcal, consumed, target }: { consumedKcal: number; targetKcal: number; consumed: Macros; target: Macros }) {
  const remaining = Math.round(targetKcal - consumedKcal);
  const over = remaining < 0;
  const ratio = targetKcal > 0 ? consumedKcal / targetKcal : 0;
  const message =
    consumedKcal === 0
      ? '¡Empecemos! Registra tu primera comida.'
      : over
        ? 'Te pasaste un poco hoy. Mañana se equilibra.'
        : ratio > 0.85
          ? '¡Casi en tu meta! Cierra con algo ligero.'
          : ratio > 0.4
            ? 'Vas muy bien, sigue así.'
            : 'Buen comienzo. Prioriza proteína en la próxima comida.';
  return (
    <Card tone="accent">
      <div className="flex items-center gap-4">
        <Ring value={ratio} size={140} stroke={13} color={over ? 'var(--color-warn)' : 'var(--color-accent)'}>
          <div className="flex flex-col items-center">
            <span className="text-3xl font-bold tabular-nums text-ink">{Math.abs(remaining)}</span>
            <span className="text-[11px] text-muted">{over ? 'kcal de más' : 'kcal restantes'}</span>
          </div>
        </Ring>
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          <div>
            <p className="text-xs text-muted">Consumido</p>
            <p className="text-lg font-bold tabular-nums text-ink">
              {Math.round(consumedKcal)} <span className="text-sm font-normal text-muted">/ {targetKcal} kcal</span>
            </p>
          </div>
          <p className="text-sm leading-5 text-ink/90">{message}</p>
        </div>
      </div>
      <div className="grid grid-cols-3 gap-2">
        {MACROS.map((m) => {
          const c = Math.round(consumed[m.key]);
          const t = target[m.key];
          const pct = t > 0 ? Math.min(1, c / t) : 0;
          return (
            <div key={m.key} className="flex flex-col gap-1.5 rounded-2xl bg-elevated/70 p-2.5">
              <p className="text-[11px] text-muted">{m.label}</p>
              <p className="whitespace-nowrap text-sm font-semibold tabular-nums text-ink">
                {c}
                <span className="text-xs font-normal text-muted"> / {t} g</span>
              </p>
              <div className="h-1.5 overflow-hidden rounded-full bg-line/70">
                <div className="h-full rounded-full transition-[width] duration-500" style={{ width: `${pct * 100}%`, backgroundColor: m.color }} />
              </div>
            </div>
          );
        })}
      </div>
    </Card>
  );
}

// ───────────────────────────── Acciones rápidas ─────────────────────────────

const QUICK: { path: string; label: string; icon: IconName; color: string }[] = [
  { path: '/food/photo', label: 'Foto', icon: 'camera', color: 'var(--color-accent)' },
  { path: '/food/barcode', label: 'Código', icon: 'barcode', color: 'var(--color-sky)' },
  { path: '/journal', label: 'Diario', icon: 'journal', color: 'var(--color-sun)' },
  { path: '/food/quick', label: 'Rápido', icon: 'flash', color: 'var(--color-coral)' },
];

export function QuickActions() {
  return (
    <div role="group" aria-label="Comidas y diario" className="quick grid grid-cols-4 gap-2">
      {QUICK.map((q) => (
        <button
          key={q.path}
          type="button"
          onClick={() => navigate(q.path)}
          className="tap flex flex-col items-center gap-1.5 rounded-2xl py-2 transition-transform active:scale-95"
        >
          <span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ backgroundColor: `color-mix(in srgb, ${q.color} 16%, transparent)`, color: q.color }}>
            <Icon name={q.icon} size={22} />
          </span>
          <span className="text-xs font-medium text-ink">{q.label}</span>
        </button>
      ))}
    </div>
  );
}

// ───────────────────────────── Comidas ─────────────────────────────

const MEAL_ICONS: Record<MealType, IconName> = { breakfast: 'cup', lunch: 'meal', snack: 'fruit', dinner: 'moon' };
/** Reparto orientativo de la meta diaria entre comidas. */
const MEAL_SHARE: Record<MealType, number> = { breakfast: 0.25, lunch: 0.35, snack: 0.1, dinner: 0.3 };

export function MealsCard({ meals, targetKcal }: { meals: Meal[]; targetKcal: number | null }) {
  const remove = async (m: Meal) => {
    if (!confirmAction(`¿Quitar "${m.foodName}" de hoy? Se devolverán las cantidades descontadas de la despensa.`)) return;
    try {
      await resilient(() => deleteMeal(db, m.id));
    } catch (e) {
      window.alert(describeError(e, 'No se pudo quitar la comida.'));
    }
  };
  return (
    <div className="flex flex-col gap-3">
      <h2 className="px-1 text-lg font-bold text-ink">Comidas de hoy</h2>
      {MEAL_TYPES.map((type) => {
        const items = meals.filter((m) => m.mealType === type);
        const kcal = Math.round(items.reduce((s, m) => s + m.kcal, 0));
        const suggested = Math.round(((targetKcal ?? 0) * MEAL_SHARE[type]) / 10) * 10;
        return (
          <Card
            key={type}
            title={MEAL_TYPE_LABELS[type]}
            icon={MEAL_ICONS[type]}
            subtitle={targetKcal === null ? undefined : items.length ? `${kcal} kcal · sugerido ~${suggested}` : `Sugerido ~${suggested} kcal`}
            right={
              <button
                type="button"
                onClick={() => navigate(to('/food/search', { mealType: type }))}
                className="tap flex h-11 w-11 items-center justify-center rounded-full bg-accent/15 text-accent active:scale-95"
                aria-label={`Agregar a ${MEAL_TYPE_LABELS[type]}`}
              >
                <Icon name="plus" size={20} />
              </button>
            }
          >
            {items.length > 0 ? (
              <ul className="flex flex-col">
                {items.map((m) => (
                  <li key={m.id} className="flex items-center gap-3 border-t border-line/50 py-2 first:border-t-0 first:pt-0">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-medium text-ink">{m.foodName}</p>
                      <p className="truncate text-xs text-muted">
                        {m.portionLabel && m.portionLabel !== formatNumber(m.grams ?? 0) + ' g' ? `${m.portionLabel} · ` : ''}
                        {m.grams !== null ? `${formatNumber(m.grams)} g · ` : ''}P {formatNumber(m.proteinG)} · C {formatNumber(m.carbsG)} · G {formatNumber(m.fatG)}
                      </p>
                    </div>
                    {m.entryMethod === 'photo' ? <Pill text="📷" /> : null}
                    <span className="text-sm font-semibold tabular-nums text-ink">{Math.round(m.kcal)}</span>
                    <button type="button" onClick={() => void remove(m)} className="tap -mr-2 grid size-11 shrink-0 place-items-center text-muted" aria-label={`Eliminar ${m.foodName}`}>
                      <Icon name="close" size={16} />
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </Card>
        );
      })}
    </div>
  );
}

// ───────────────────────────── Semana ─────────────────────────────

const DAY_LETTERS = ['D', 'L', 'M', 'X', 'J', 'V', 'S'];

export function WeekCard({ week, targetKcal, streak }: { week: { date: ISODate; kcal: number }[]; targetKcal: number; streak: number }) {
  const logged = week.filter((d) => d.kcal > 0);
  const avg = logged.length ? Math.round(logged.reduce((s, d) => s + d.kcal, 0) / logged.length) : null;
  const max = Math.max(targetKcal * 1.25, ...week.map((d) => d.kcal));
  const H = 96;
  const targetY = H - (targetKcal / max) * H;
  return (
    <Card
      title="Tu semana"
      emoji="📊"
      subtitle={avg !== null ? `Promedio ${avg} kcal · meta ${targetKcal}` : 'Registra comidas para ver tu progreso'}
      right={streak > 0 ? <Pill tone="sun" text={`🔥 ${streak} ${streak === 1 ? 'día' : 'días'}`} /> : undefined}
    >
      <div className="relative" style={{ height: H + 20 }}>
        <div className="absolute inset-x-0 border-t border-dashed border-accent/60" style={{ top: targetY }} aria-hidden />
        <div className="absolute inset-x-0 top-0 flex items-end justify-between gap-2" style={{ height: H }}>
          {week.map((d, i) => {
            const h = d.kcal > 0 ? Math.max(6, (d.kcal / max) * H) : 4;
            const isToday = i === week.length - 1;
            const over = d.kcal > targetKcal * 1.1;
            return (
              <div key={d.date} className="flex flex-1 flex-col items-center justify-end" style={{ height: H }}>
                <div
                  className={`w-full max-w-7 rounded-lg transition-[height] duration-500 ${d.kcal === 0 ? 'bg-line/60' : over ? 'bg-warn/80' : isToday ? 'bg-accent' : 'bg-accent/45'}`}
                  style={{ height: h }}
                  title={`${d.kcal} kcal`}
                />
              </div>
            );
          })}
        </div>
        <div className="absolute inset-x-0 bottom-0 flex justify-between gap-2">
          {week.map((d, i) => (
            <span key={d.date} className={`flex-1 text-center text-[11px] ${i === week.length - 1 ? 'font-bold text-accent' : 'text-muted'}`}>
              {DAY_LETTERS[new Date(parseISODate(d.date)).getUTCDay()]}
            </span>
          ))}
        </div>
      </div>
    </Card>
  );
}

// ───────────────────────────── Consejo del día ─────────────────────────────

const TIPS: readonly { emoji: string; text: string }[] = [
  { emoji: '🍗', text: 'Incluye una porción de proteína (del tamaño de tu palma) en cada comida: te mantiene saciado y protege tu músculo.' },
  { emoji: '💧', text: 'Bebe agua antes de cada comida. A veces la sed se confunde con hambre.' },
  { emoji: '🥗', text: 'Llena medio plato con verduras: aportan volumen y fibra con muy pocas calorías.' },
  { emoji: '⚖️', text: 'Pésate a la misma hora, en ayunas. Lo que importa es el promedio semanal, no un día suelto.' },
  { emoji: '🍚', text: 'Una taza de arroz cocido son ~200 kcal. Medirla un par de veces te ayuda a calcular “a ojo” después.' },
  { emoji: '🛢️', text: 'Una cucharada de aceite suma ~120 kcal. En frituras y salteados es la caloría que más se escapa.' },
  { emoji: '🚶', text: 'Caminar 30 minutos al día suma unas 150 kcal y mejora tu ánimo y tu sueño.' },
  { emoji: '😴', text: 'Dormir menos de 7 horas aumenta el hambre al día siguiente. El descanso también es parte del plan.' },
  { emoji: '🥤', text: 'Las bebidas azucaradas no llenan: una gaseosa grande puede tener lo mismo que un plato de arroz.' },
  { emoji: '📸', text: 'Fotografía tu plato antes de comer: registrar al momento es mucho más preciso que recordar después.' },
  { emoji: '🍌', text: 'Antes de entrenar, algo con carbohidratos (una fruta, pan, avena) te da energía.' },
  { emoji: '🧂', text: 'Si un día subes de peso de golpe, probablemente es agua (sal, carbohidratos). Mira la tendencia.' },
  { emoji: '🍽️', text: 'Come despacio y sin pantallas: tu cuerpo tarda ~20 minutos en sentir saciedad.' },
  { emoji: '🥑', text: 'Las grasas saludables (aguacate, maní, aceite de oliva) son buenas, pero muy densas: mide las porciones.' },
  { emoji: '🏋️', text: 'Entrenar fuerza 2–3 veces por semana ayuda a que el peso que bajes sea grasa y no músculo.' },
  { emoji: '🧠', text: 'No hay comidas prohibidas. Si un día te pasas, simplemente vuelve al plan en la siguiente comida.' },
  { emoji: '🍳', text: 'Un desayuno con proteína (huevos, yogur, queso) reduce los antojos de la tarde.' },
  { emoji: '🥜', text: 'Los snacks “saludables” también suman. Un puñado de maní ya son ~170 kcal.' },
  { emoji: '🍲', text: 'Las sopas y caldos con verduras llenan mucho con pocas calorías: un gran inicio para el almuerzo.' },
  { emoji: '📅', text: 'La constancia gana a la perfección: registrar el 80 % de los días ya da resultados.' },
];

export function TipCard({ today }: { today: ISODate }) {
  const day = Math.floor(parseISODate(today) / 86_400_000);
  const tip = TIPS[day % TIPS.length]!;
  return (
    <Card tone="violet">
      <div className="flex items-start gap-3">
        <span className="text-3xl" aria-hidden>{tip.emoji}</span>
        <div className="flex flex-col gap-1">
          <p className="text-xs font-semibold uppercase tracking-wide text-violet">Consejo del día</p>
          <p className="text-sm leading-5 text-ink">{tip.text}</p>
        </div>
      </div>
    </Card>
  );
}

export function NoMealsHint() {
  return (
    <button type="button" className="tap flex w-full items-center gap-3 rounded-2xl bg-accent/10 p-4 text-left" onClick={() => navigate('/food/photo')}>
      <Icon name="camera" className="text-accent" />
      <span className="flex-1 text-sm text-muted"><strong className="block text-base text-ink">Saca una foto de tu plato</strong>Revisa los alimentos antes de guardarlos.</span>
      <Icon name="forward" size={17} className="text-accent" />
    </button>
  );
}
