import { useRef, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { Button, Card, Chip, Notice, NumberField, Page, TextField, confirmAction } from '../../components/ui';
import { todayLocalISODate } from '../../core/dateUtils';
import { db } from '../../db/db';
import type { FoodRow, MealType } from '../../db/models';
import { searchFoods } from '../../db/repositories';
import { describeError } from '../../db/resilience';
import { defaultMealType, MEAL_TYPES, MEAL_TYPE_LABELS, nutrientsForGrams, parseDecimal } from '../../lib/nutrition';
import { navigate, to, useRoute } from '../../router';
import { recordWithStock } from '../../services/pantry';
import { logPlate, readRecipe, recipeDetails, recipeFood, removeRecipe, saveRecipe } from '../../services/recipes';
import { PlatePhoto, type PlateResult, type Selection } from './PlatePhoto';

type Line = Selection & { amount: string };
type Props = { initialLines?: Line[]; photo: PlateResult | null; onFinish: () => void };
type Mode = 'plate' | 'recipe';

export function RecipeEditor({ photo, onFinish, initialLines = [] }: Props) {
  const { query } = useRoute();
  const initial = query.get('mealType') as MealType;
  const [mealType, setMealType] = useState<MealType>(MEAL_TYPES.includes(initial) ? initial : defaultMealType());
  const [mode, setMode] = useState<Mode>(photo || initialLines.length ? 'plate' : 'recipe');
  const [editing, setEditing] = useState<FoodRow | null>(null);
  const [name, setName] = useState('');
  const [search, setSearch] = useState('');
  const [lines, setLines] = useState<Line[]>(initialLines);
  const [portions, setPortions] = useState('1');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState(initialLines.length ? 'Distribución de ejemplo. Revisa el tipo de preparación y los gramos de cada ingrediente antes de guardar.' : '');
  const [correction, setCorrection] = useState<Omit<Selection, 'food'> | null>(null);
  const anchor = useRef<HTMLDivElement>(null);
  const requestId = useRef('');
  const inFlight = useRef(false);
  const foods = useLiveQuery(() => searchFoods(db, search, 9), [search]);
  const saved = useLiveQuery(async () => (await db.food_catalog.filter(f => !!f.recipe_json).toArray()).reverse(), []);
  const open = (id: number) => navigate(to('/food/portion', { foodId: id, mealType }));
  const protectDraft = () => (!name.trim() && !lines.length) || confirmAction('¿Descartar los cambios de este plato?');
  const clear = () => {
    setEditing(null);
    setNotice('');
    setLines([]);
    setName('');
    setSearch('');
    setPortions('1');
    setCorrection(null);
    setError('');
  };
  const add = (entry: Selection) => {
    setLines(current => current.some(i => i.food.id === entry.food.id) ? current :
      [...current, { ...entry, amount: String(entry.food.defaultServingG) }]);
    setSearch('');
    setCorrection(null);
    setError('');
  };
  const run = async (fn: () => Promise<void>) => {
    if (inFlight.current) return;
    inFlight.current = true;
    setBusy(true);
    setError('');
    setNotice('');
    try { await fn(); }
    catch (e) { setError(describeError(e)); }
    finally { setBusy(false); inFlight.current = false; }
  };

  const load = (id: number, copy: boolean) => {
    if (!protectDraft()) return;
    void run(async () => {
      const data = await readRecipe(db, id);
      clear();
      setMode('recipe');
      setEditing(copy ? null : data.row);
      setName((copy ? 'Copia de ' : '') + data.row.name);
      setPortions(String(data.servings));
      setLines(data.ingredients.map(i => ({ food: i.food, amount: String(i.grams) })));
      window.scrollTo(0, 0);
    });
  };
  const recipeMode = mode === 'recipe';
  const ingredients = lines.map(i => ({ food: i.food, grams: parseDecimal(i.amount), hint: i.hint }));
  const servings = Number(portions);
  let warning = '';
  let summary = '';
  try {
    if (!lines.length) throw new Error('Añade alimentos para empezar.');
    if (recipeMode) {
      const recipe = recipeFood(name, ingredients, servings);
      const grams = recipe.defaultServingG!;
      summary = `${grams} g · ≈ ${nutrientsForGrams(recipe, grams).kcal} kcal por porción`;
    } else {
      if (ingredients.some(i => !(i.grams > 0 && i.grams <= 5000))) throw new Error('Revisa los gramos de cada alimento.');
      const total = ingredients.reduce((sum, i) => sum + nutrientsForGrams(i.food, i.grams).kcal, 0);
      summary = `${lines.length} ${lines.length === 1 ? 'alimento' : 'alimentos'} · ≈ ${total} kcal en el plato`;
    }
  } catch (e) {
    warning = e instanceof Error ? e.message : 'Revisa los ingredientes.';
  }
  const save = () => void run(async () => {
    if (recipeMode) {
      const id = await saveRecipe(db, name, ingredients, servings, editing ?? undefined);
      onFinish();
      if (editing) {
        clear();
        setNotice('Cambios guardados. El diario anterior se conserva.');
        window.scrollTo(0, 0);
      } else open(id);
    } else {
      requestId.current ||= crypto.randomUUID();
      const parts = ingredients.map(i => ({ foodId: i.food.id, grams: i.grams }));
      const date = todayLocalISODate();
      await recordWithStock(db, parts, requestId.current, true,
        () => logPlate(db, ingredients, date, mealType, requestId.current, !!photo), confirmAction);
      onFinish();
      navigate('/', { replace: true });
    }
  });
  const action = !recipeMode ? 'Registrar en ' + MEAL_TYPE_LABELS[mealType].toLowerCase()
    : editing ? 'Guardar cambios' : 'Guardar y elegir porción';

  return (
    <Page title="Mis comidas" footer={<>
      {error && <Notice tone="error" text={error} />}
      <Button label={action} disabled={!!warning || (recipeMode && !name.trim())} loading={busy} onClick={save} />
    </>}>
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-card p-1">
        {(['plate', 'recipe'] as const).map(key =>
          <button type="button" key={key} aria-pressed={mode === key} disabled={busy}
            className={`tap rounded-xl px-2 py-3 text-sm font-semibold ${mode === key ? 'bg-accent text-bg' : 'text-muted'}`}
            onClick={() => { setMode(key); setError(''); }}>
            {key === 'plate' ? 'Plato de hoy' : 'Mis recetas'}
          </button>)}
      </div>
      {notice && <Notice tone="success" text={notice} />}
      {photo && <PlatePhoto photo={photo} entries={lines} onPick={add} onSearch={(area, hint) => {
        setCorrection({ area, hint });
        setSearch('');
        anchor.current?.scrollIntoView({ block: 'start' });
        anchor.current?.querySelector('input')?.focus({ preventScroll: true });
      }} />}
      <Card title={recipeMode ? (editing ? 'Editar receta' : 'Nueva receta') : 'Tu plato'}
        right={lines.length || name ? <button type="button" className="tap text-sm text-muted" onClick={() => { if (protectDraft()) clear(); }}>Limpiar</button> : undefined}>
        {recipeMode ? <>
          <p className="text-sm text-muted">{editing ? 'Los cambios se aplican a las próximas porciones. El diario anterior se conserva.' :
            'Guarda la combinación para otro día. Podrás elegir una porción antes de registrarla.'}</p>
          <TextField label="Nombre" placeholder="Ej. Mi desayuno" value={name} onChange={setName} />
          <NumberField integer label="¿Cuántas porciones salen?" value={portions} onChange={setPortions} />
          {editing && <Button compact variant="ghost" label="Convertir en copia" onClick={() => {
            setEditing(null); setName('Copia de ' + name);
          }} />}
        </> : <>
          <p className="text-sm text-muted">Usa las cantidades que serviste. Cada alimento quedará por separado en el diario.</p>
          {servings !== 1 && <Notice tone="warn" text="Aquí se registran todos los gramos de la lista. Para dividir en porciones vuelve a Mis recetas." />}
          <div className="flex flex-wrap gap-1.5">
            {MEAL_TYPES.map(t => <Chip key={t} label={MEAL_TYPE_LABELS[t]} selected={mealType === t} onClick={() => setMealType(t)} />)}
          </div>
        </>}
        <div aria-live="polite" className="flex flex-col gap-3">
          {lines.map(({ food, amount }, idx) => {
            const setAmount = (value: string) => setLines(current => current.map(i =>
              i.food.id === food.id ? { ...i, amount: value } : i));
            return <div key={food.id} className="border-t border-line pt-3">
              <div className="flex items-end gap-3">
                <div className="min-w-0 flex-1 break-words"><NumberField label={`${idx + 1}. ${food.name}`} value={amount} suffix="g" onChange={setAmount} /></div>
                <button type="button" className="tap py-3 text-sm text-coral" aria-label={'Quitar ' + food.name}
                  onClick={() => setLines(lines.filter(i => i.food.id !== food.id))}>Quitar</button>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {food.portions.slice(0, 4).map((p, i) => <button key={i} type="button"
                  className={`tap rounded-lg px-2 py-1.5 text-xs ${parseDecimal(amount) === p.grams ? 'bg-accent/15 text-accent' : 'bg-elevated text-muted'}`}
                  onClick={() => setAmount(String(p.grams))}>{p.label} · {p.grams} g</button>)}
              </div>
            </div>;
          })}
          {summary && <strong className="text-accent">{summary}</strong>}
          {warning && <p className="text-sm text-muted">{warning}</p>}
          {!!lines.length && <p className="text-xs text-muted">Las cantidades son ajustables. Evita añadir un plato completo junto con los ingredientes que ya incluye.</p>}
        </div>
      </Card>
      <div ref={anchor} className="scroll-mt-20">
        <Card title={correction ? 'Corregir ingrediente' : 'Añadir ingredientes'}>
          {correction && <button type="button" className="tap text-left text-sm text-accent"
            onClick={() => { setCorrection(null); setSearch(''); }}>Cancelar corrección</button>}
          <TextField label="Buscar en el catálogo" value={search} onChange={setSearch} placeholder="Arroz, huevo, pollo…" />
          <div className="flex flex-wrap gap-2">
            {foods?.filter(f => f.id !== editing?.id).map(food => {
              const added = lines.some(i => i.food.id === food.id);
              return <button key={food.id} type="button" disabled={added || busy} onClick={() => add({ food, ...correction })}
                className="tap break-words rounded-xl bg-elevated px-3 py-2 text-left text-sm text-ink disabled:opacity-50">{added ? '✓' : '+'} {food.name}</button>;
            })}
            {foods?.length === 0 && <p className="text-sm text-muted">Sin coincidencias. Prueba otro nombre.</p>}
          </div>
          <Button variant="ghost" compact label="Ver coctelería sin alcohol" onClick={() => setSearch('mocktail')} />
        </Card>
      </div>
      {!!saved?.length && <Card title="Recetas guardadas">
        {saved.map(f => {
          const details = recipeDetails(f.recipe_json!);
          return <div key={f.id} className="rounded-xl bg-elevated px-3 py-2">
            <button type="button" className="tap w-full break-words py-1 text-left" onClick={() => { if (protectDraft()) open(f.id); }}>
              <span className="block font-semibold text-ink">{f.name}</span>
              <span className="text-xs text-accent">{details.servings} {details.servings === 1 ? 'porción' : 'porciones'} · {f.default_serving_g} g c/u</span>
              <span className="mt-1 block text-xs text-muted">{details.items.map(i => i.name + ' · ' + i.grams + ' g').join(', ')}</span>
            </button>
            <div className="flex flex-wrap justify-between gap-1 text-sm">
              <button type="button" className="tap py-2 text-accent" disabled={busy} onClick={() => load(f.id, false)}>Editar</button>
              <button type="button" className="tap py-2 text-ink" disabled={busy} onClick={() => load(f.id, true)}>Duplicar</button>
              <button type="button" className="tap py-2 text-coral" disabled={busy} onClick={() => {
                if (!confirmAction('¿Eliminar «' + f.name + '»? Se conservarán los registros del diario.')) return;
                void run(async () => {
                  await removeRecipe(db, f);
                  if (editing?.id === f.id) clear();
                });
              }}>Eliminar</button>
            </div>
          </div>;
        })}
      </Card>}
    </Page>
  );
}
