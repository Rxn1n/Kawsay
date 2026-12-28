import { useEffect, useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, Card, Chip, Notice } from '../../components/ui';
import { db } from '../../db/db';
import { mapFood, type Food } from '../../db/models';
import { describeError } from '../../db/resilience';
import { photoPreference } from '../../services/photoHistory';
import { recognizeArea } from '../../services/vision/foodRecognition';
import { releaseVisionModel } from '../../services/vision/mediapipe';
import type { RankedEstimate } from './estimate';
import { focusRect, plateChoices, type FocusArea } from './plate';

export interface PlateResult {
  previewUrl: string;
  ranked: RankedEstimate[];
  sides: RankedEstimate[];
}

export interface Selection {
  food: Food;
  area?: FocusArea;
  hint?: string;
}

type Props = {
  photo: PlateResult;
  entries: Selection[];
  onPick: (selection: Selection) => void;
  onSearch: (area?: FocusArea, hint?: string) => void;
};

const center = { x: 0.5, y: 0.5, size: 0.48 };

export function PlatePhoto({ photo, entries, onPick, onSearch }: Props) {
  const ref = useRef<HTMLImageElement>(null);
  const [dimensions, setDimensions] = useState({ width: 1, height: 1 });
  const [area, setArea] = useState<FocusArea>(center);
  const [selection, setSelection] = useState<RankedEstimate[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  useEffect(() => () => releaseVisionModel('food'), []);
  const { width, height } = dimensions;
  const rect = focusRect(width, height, area);
  const hint = selection?.[0]?.estimate.seedKey;
  const choices = selection === null ? plateChoices(photo.ranked, photo.sides) : plateChoices(selection);
  const result = useLiveQuery(async () => {
    const keys = [...choices.matches, ...choices.alternatives];
    const rows = keys.length ? await db.food_catalog.where('seed_key').anyOf(keys).toArray() : [];
    const ordered = (list: string[]) => list.flatMap(key => {
      const row = rows.find(r => r.seed_key === key);
      return row ? [mapFood(row)] : [];
    });
    const preference = await photoPreference(db, hint, true);
    return { matches: ordered(choices.matches), alternatives: ordered(choices.alternatives),
      remembered: preference && (preference.preferred || preference.total === 1) ? preference.food : null, origin: selection };
  }, [choices.matches.join('|'), choices.alternatives.join('|'), hint, selection]);

  const foods = result?.origin === selection ? result : null;
  const move = (patch: Partial<FocusArea>) => {
    if (busy) return;
    setArea(old => ({ ...old, ...patch }));
    setSelection(null);
    setError('');
  };
  const analyze = async () => {
    if (busy || !ref.current) return;
    setBusy(true);
    setError('');
    try {
      setSelection(await recognizeArea(db, ref.current, area));
    } catch (e) {
      setError(describeError(e, 'Prueba a seleccionar otra zona.'));
    } finally {
      setBusy(false);
    }
  };
  const pick = (food: Food, remembered = false) => {
    const exists = entries.some(entry => entry.food.id === food.id);
    return <button type="button" key={food.id} disabled={busy || exists} onClick={() => {
      onPick({ food, area: selection ? area : undefined, hint });
      setSelection(null);
    }} className="tap break-words rounded-xl border border-line bg-elevated px-3 py-2 text-left text-sm text-ink disabled:opacity-50">
      {exists ? '✓ ' : '+ '}{remembered && 'Elegiste antes · '}{food.name}
    </button>;
  };
  const skip = foods?.remembered?.id;
  const alternatives = foods?.alternatives.filter(f => f.id !== skip);
  return (
    <Card title="Explorar la foto" emoji="📷">
      <p className="text-sm text-muted">Toca un alimento, ajusta el cuadro y analiza esa zona. Repite para cada parte del plato.</p>
      <button type="button" disabled={busy} aria-label="Ubicar recorte sobre el alimento"
        className="relative mx-auto block w-fit max-w-full cursor-crosshair overflow-hidden rounded-2xl"
        onClick={e => {
          if (e.detail === 0) return;
          const box = e.currentTarget.getBoundingClientRect();
          move({ x: (e.clientX - box.left) / box.width, y: (e.clientY - box.top) / box.height });
        }}
        onKeyDown={e => {
          const dx = Number(e.key === 'ArrowRight') - Number(e.key === 'ArrowLeft');
          const dy = Number(e.key === 'ArrowDown') - Number(e.key === 'ArrowUp');
          if (dx || dy) {
            e.preventDefault();
            move({ x: Math.max(0, Math.min(1, area.x + dx * 0.08)), y: Math.max(0, Math.min(1, area.y + dy * 0.08)) });
          }
        }}>
        <img src={photo.previewUrl} ref={ref} draggable={false} alt="Plato fotografiado"
          onLoad={({ currentTarget: im }) => setDimensions({ width: im.naturalWidth, height: im.naturalHeight })}
          className="block max-h-64 max-w-full" />
        <span className="pointer-events-none absolute rounded-xl border-2 border-white shadow-[0_0_0_100vmax_rgba(0,0,0,.43)]"
          style={{ left: rect.left / width * 100 + '%', top: rect.top / height * 100 + '%',
            width: rect.side / width * 100 + '%', height: rect.side / height * 100 + '%' }} />
        {entries.map(({ food, area: point }, i) => {
          if (!point) return null;
          const box = focusRect(width, height, point);
          return <span key={food.id} className="absolute grid size-6 -translate-x-1/2 -translate-y-1/2 place-items-center rounded-full bg-accent text-xs font-bold text-bg"
            style={{ left: (box.left + box.side / 2) / width * 100 + '%', top: (box.top + box.side / 2) / height * 100 + '%' }}>{i + 1}</span>;
        })}
      </button>
      <div className="flex flex-wrap justify-center gap-1">
        {[0.30, 0.48, 0.72].map((size, i) => <Chip key={size} label={['Chico', 'Medio', 'Grande'][i]!}
          selected={area.size === size} onClick={() => move({ size })} />)}
      </div>
      {!!entries.length && <p className="text-sm text-accent break-words" role="status">
        En tu plato · {entries.map(i => i.food.name).join(' · ')}
      </p>}
      <Button label="Analizar zona" disabled={width <= 1} loading={busy} onClick={() => void analyze()} />
      {error && <Notice tone="error" text={error} />}
      <div aria-live="polite" className="flex flex-col gap-2">
        <p className="text-sm font-semibold text-ink">{selection ? 'Opciones para esta zona' : 'Opciones del plato completo'}</p>
        {foods && <div className="flex flex-wrap gap-1.5">
          {foods.remembered && pick(foods.remembered, true)}
          {foods.matches.filter(f => f.id !== skip).map(f => pick(f))}
          {!foods.matches.length && !foods.remembered && <p className="text-sm text-muted">Sin coincidencia clara. Prueba otro encuadre o busca por nombre.</p>}
        </div>}
        {!!alternatives?.length && <>
          <p className="text-xs text-muted">Otras opciones del catálogo para confirmar</p>
          <div className="flex flex-wrap gap-1.5">{alternatives.map(f => pick(f))}</div>
        </>}
      </div>
      <Button variant="ghost" compact label="Corregir por nombre" disabled={busy} onClick={() => onSearch(selection ? area : undefined, hint)} />
      {selection && <button type="button" className="tap text-sm text-muted" onClick={() => move(center)}>Volver al plato completo</button>}
    </Card>
  );
}
