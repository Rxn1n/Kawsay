import { useRef, type PointerEvent } from 'react';
import { formatShortDate } from '../lib/format';
import { Icon } from './Icon';

type Point = { date: string; value: number | null };
type Props = {
  points: Point[];
  selected: string;
  choose: (date: string) => void;
  label: string;
  tone: string;
  format: (value: number) => string;
  ceiling?: number;
};

export function DayChart({ points, selected, choose, label, tone, format, ceiling }: Props) {
  const drag = useRef<{ id: number; x: number; y: number; moving: boolean } | null>(null);
  const last = points.length - 1;
  if (last < 0) return null;
  const index = points.findIndex(p => p.date === selected);
  const current = index < 0 ? last : index;
  const day = points[current]!;
  const max = Math.max(1, ceiling ?? 0, ...points.map(p => p.value ?? 0));
  const text = formatShortDate(day.date) + ' · ' + (day.value === null ? 'Sin registro' : format(day.value));
  const move = (i: number) => {
    const next = points[Math.max(0, Math.min(i, last))]!;
    if (next.date !== selected) choose(next.date);
  };
  const pointAt = (e: PointerEvent<HTMLDivElement>) => {
    const box = e.currentTarget.getBoundingClientRect();
    move(Math.floor((e.clientX - box.left) * points.length / box.width));
  };
  return <div className="day-chart">
    <div className="flex items-center justify-between gap-1 text-sm font-semibold tabular-nums">
      <button aria-label="Día anterior" type="button" disabled={!current} onClick={() => move(current-1)}><Icon name="back" size={17} /></button>
      <span aria-live="polite">{text}</span>
      <button aria-label="Día siguiente" type="button" disabled={current === last} onClick={() => move(current+1)}><Icon name="forward" size={17} /></button>
    </div>
    <div className="plot" role="slider" aria-label={label} tabIndex={0}
      aria-valuemin={1} aria-valuemax={points.length} aria-valuenow={current+1} aria-valuetext={text}
      onKeyDown={e => {
        const keys: Record<string, number> = { ArrowRight: current+1, ArrowUp: current+1, ArrowLeft: current-1, ArrowDown: current-1, Home: 0, End: last };
        if (Object.hasOwn(keys, e.key)) { e.preventDefault(); move(keys[e.key]!); }
      }}
      onPointerDown={e => {
        if (!e.isPrimary || e.button !== 0) return;
        drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY, moving: false };
        e.currentTarget.setPointerCapture(e.pointerId);
      }}
      onPointerMove={e => {
        const start = drag.current;
        if (!start || start.id !== e.pointerId) return;
        if (!start.moving) {
          const dx = Math.abs(e.clientX - start.x);
          const dy = Math.abs(e.clientY - start.y);
          if (dy > 6 && dy > dx) { drag.current = null; return; }
          if (dx < 5) return;
          start.moving = true;
        }
        pointAt(e);
      }}
      onPointerUp={e => { if (drag.current?.id === e.pointerId) pointAt(e); }}
      onPointerCancel={() => { drag.current = null; }}
      onLostPointerCapture={() => { drag.current = null; }}>
      {points.map(({ date, value }, i) => <span key={date} aria-hidden="true" data-selected={i === current}>
        <i className={value === null ? 'bg-muted/40' : tone}
          style={{ height: value === null ? 3 : Math.max(6, value / max * 92) }} />
        {points.length <= 7 && <small>{Number(date.slice(-2))}</small>}
      </span>)}
    </div>
    {points.length > 7 && <div className="mt-1 flex justify-between text-xs text-muted">
      <span>{formatShortDate(points[0]!.date)}</span><span>{formatShortDate(points[last]!.date)}</span>
    </div>}
  </div>;
}
