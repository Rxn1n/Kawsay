import { useState } from 'react';
import { Button, Card, Notice, TextField, confirmAction } from '../../components/ui';
import { Icon } from '../../components/Icon';
import type { MealType } from '../../db/models';
import { normalizeSearchText } from '../../db/repositories/foodRepo';
import { MEAL_TYPE_LABELS, parseDecimal } from '../../lib/nutrition';
import { expandServing, type MenuData } from '../../services/planner';
import { suggestions } from './ideas';
import { slot, type Part, type PlannedMeal } from './week';

const draft = (items: Part[]) => items.map(i => ({ foodId: i.foodId, amount: String(i.grams) }));

interface Props {
  data: MenuData;
  date: string;
  type: MealType;
  busy: boolean;
  cancel: () => void;
  save: (value: PlannedMeal | null) => void;
}

export function MenuEditor({ data, date, type, busy, cancel, save }: Props) {
  const current = data.week.meals[slot(date, type)];
  const [name, setName] = useState(current?.name ?? '');
  const [note, setNote] = useState(current?.note ?? '');
  const [items, setItems] = useState(() => draft(current?.items ?? []));
  const [pick, setPick] = useState<number | null>(null);
  const [query, setQuery] = useState('');
  const [error, setError] = useState('');
  const training = data.week.training.includes(date);
  const ideas = suggestions(data.foods, type, training);
  const recipes = [...data.rows.values()].filter(r => r.recipe_json);
  const words = normalizeSearchText(query).split(' ');
  const matches = data.foods.filter(f => !data.rows.get(f.id)?.recipe_json &&
    words.every(w => normalizeSearchText(f.name + ' ' + (f.brand ?? '')).includes(w)))
    .sort((a, b) => Number(b.isFavorite) - Number(a.isFavorite) || b.useCount - a.useCount).slice(0, 12);

  const apply = (key: string) => {
    if (!key || (items.length && !confirmAction('¿Reemplazar los ingredientes del borrador?'))) return;
    try {
      if (key.startsWith('r')) {
        const id = Number(key.slice(1));
        setItems(draft(expandServing(data.rows, id)));
        setName(data.byId.get(id)!.name.slice(0, 120));
        setNote('');
      } else {
        const idea = ideas[Number(key)]!;
        setItems(draft(idea.items));
        setName(idea.name);
        setNote(idea.note);
      }
      setPick(null);
      setError('');
    } catch (e) { setError((e as Error).message); }
  };
  const submit = () => {
    const parts = items.map(i => ({ foodId: i.foodId, grams: parseDecimal(i.amount) }));
    if (!name.trim() || name.trim().length > 120) return setError('Escribe un nombre de hasta 120 caracteres.');
    if (!parts.length || parts.length > 60) return setError('Elige de 1 a 60 ingredientes.');
    if (parts.some(i => !(i.grams >= 0.1 && i.grams <= 5000))) return setError('Revisa los gramos de cada ingrediente.');
    setError('');
    save({ name: name.trim(), note: note.trim(), items: parts });
  };

  return <Card title={MEAL_TYPE_LABELS[type]} subtitle={date} tone="accent">
    <select aria-label="Elegir una idea o receta" value="" disabled={busy} onChange={e => apply(e.target.value)}
      className="w-full rounded-xl bg-elevated p-3 text-sm text-ink">
      <option value="">Elegir una idea o receta…</option>
      {recipes.length > 0 && <optgroup label="Mis recetas · una porción">
        {recipes.map(r => <option key={r.id} value={'r' + r.id}>{r.name}</option>)}
      </optgroup>}
      <optgroup label={training && type === 'snack' ? 'Ideas para llevar' : 'Ideas de Kawsay'}>
        {ideas.map((idea, i) => <option key={idea.name} value={String(i)}>{idea.name}</option>)}
      </optgroup>
    </select>
    <TextField label="Nombre del plato" placeholder="Ej. Mi desayuno" value={name} onChange={v => setName(v.slice(0, 120))} />
    <p className="text-xs leading-5 text-muted">Toca un ingrediente para sustituirlo. Ajusta las cantidades y la preparación a tu gusto.</p>
    {items.map((item, i) => {
      const food = data.byId.get(item.foodId)!;
      return <div key={i} className="flex items-center gap-2">
        <button className="min-w-0 flex-1 break-words text-left text-sm text-accent" onClick={() => { setQuery(''); setPick(i); }}>
          {food.name} <span className="text-xs">↔</span>
        </button>
        <input aria-label={'Gramos de ' + food.name} inputMode="decimal" value={item.amount}
          className="w-20 rounded-xl bg-elevated p-2 text-right text-ink"
          onChange={e => setItems(items.map((v, index) => index === i ? { ...v, amount: e.target.value } : v))} />
        <span className="text-xs text-muted">g</span>
        <button aria-label={'Quitar ' + food.name} className="p-2 text-muted" onClick={() => {
          setItems(items.filter((_, index) => index !== i)); setPick(null);
        }}><Icon name="trash" size={16} /></button>
      </div>;
    })}
    {pick === null ? <Button variant="secondary" label="Añadir ingrediente" icon="plus" compact
      onClick={() => { setPick(-1); setQuery(''); }} /> : <div className="flex flex-col gap-2 rounded-xl border border-line p-3">
      <TextField label={pick < 0 ? 'Buscar alimento' : 'Sustituir ' + data.byId.get(items[pick]!.foodId)!.name}
        value={query} onChange={setQuery} autoFocus />
      <div className="max-h-52 overflow-auto">
        {matches.map(f => <button className="block w-full border-b border-line py-3 text-left text-sm text-ink" key={f.id}
          onClick={() => {
            if (pick < 0) {
              setItems([...items, { foodId: f.id, amount: String(f.defaultServingG) }]);
              if (!name.trim()) setName(f.name.slice(0, 120));
            } else setItems(items.map((v, i) => i === pick ? { ...v, foodId: f.id } : v));
            setPick(null);
          }}>{f.name}{f.brand ? ' · ' + f.brand : ''}</button>)}
        {!matches.length && <p className="text-sm text-muted">Sin coincidencias en el catálogo local.</p>}
      </div>
      <Button variant="ghost" compact label="Cerrar buscador" onClick={() => setPick(null)} />
    </div>}
    <label className="flex flex-col gap-1 text-sm text-ink">Preparación o nota
      <textarea rows={3} maxLength={400} value={note} className="rounded-xl bg-elevated p-3" onChange={e => setNote(e.target.value)} />
    </label>
    {error && <Notice tone="error" text={error} />}
    <Button label="Guardar en el menú" disabled={pick !== null} loading={busy} onClick={submit} />
    <div className="flex justify-between">
      <Button variant="ghost" compact disabled={busy} label="Cancelar" onClick={cancel} />
      {current && <Button variant="ghost" compact disabled={busy} label="Quitar del menú" onClick={() => {
        if (confirmAction('¿Quitar este plato del menú? El diario se conserva.')) save(null);
      }} />}
    </div>
  </Card>;
}
