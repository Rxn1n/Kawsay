import { useLiveQuery } from 'dexie-react-hooks';
import { lazy, useEffect, useRef, useState } from 'react';

import { Icon, type IconName } from '../components/Icon';
import { recordWithStock } from '../services/pantry';
import { confirmAction, Button, Card, Chip, EmptyState, Loading, Notice, NumberField, Page, Spinner, TextField } from '../components/ui';
import { DISHES } from '../data/dishes';
import { DISH_CATEGORIES, type DishCategoryKey } from '../data/dishCategories';
import { todayLocalISODate } from '../core/dateUtils';
import { db } from '../db/db';
import { describeError, resilient } from '../db/resilience';
import type { EntryMethod, Food, MealType } from '../db/models';
import { addMeal, getFoodById, insertFood, listBasicFoods, listFrequentFoods, markFoodUsed, searchFoods, setFavorite, validateNewFood, type NewFood } from '../db/repositories';
import { RecipeEditor } from '../features/food/RecipeEditor';
import { CategoryGrid, ConfidenceMeter, FoodRow, foodEmoji } from '../features/food/FoodUI';
import { categoryEstimate, localSuggestions, nutritionFor, typicalPortion, type FoodEstimate, type RankedEstimate } from '../features/food/estimate';
import { photoMemory, type PhotoResult } from '../features/food/photoMemory';
import { MacroTargetsRow } from '../features/plan/MacroTargetsRow';
import { CameraCapture, type CapturedPhoto } from '../features/vision/CameraCapture';
import { ModelGate } from '../features/vision/ModelGate';
import { formatNumber } from '../lib/format';
import { MEAL_TYPES, MEAL_TYPE_LABELS, defaultMealType, nutrientsForGrams, parseDecimal, stepGrams } from '../lib/nutrition';
import { views } from '../features/food/searchViews';
import { claimEntry, entryKey, navigate, to, useRoute } from '../router';
import { ensureEstimateFood, isEstimatedFood, listFoodsByCategory } from '../services/estimateFoods';
import { lookupBarcode, type BarcodeLookupResult } from '../services/foodLookup';
import { isValidGtin, normalizeBarcode } from '../services/openFoodFacts';
import { ComboPicker } from '../features/food/ComboPicker';
import { loadParts, parseParts } from '../features/food/combinations';
import { guidedOptions, plateHint, signalFor } from '../features/food/recognition';
import { typedPlate } from '../features/food/typedPlate';
import { combos, ingredients } from '../data/combos';
import { forgetPreference, photoPreference, portionHistory } from '../services/photoHistory';
import { recognizePlate } from '../services/vision/foodRecognition';
import { releaseVisionModel } from '../services/vision/mediapipe';

const isMealType = (v: unknown): v is MealType => typeof v === 'string' && (MEAL_TYPES as readonly string[]).includes(v);

function MealTypePicker({ value, onChange }: { value: MealType; onChange: (m: MealType) => void }) {
  return (
    <Card title="Comida">
      <div className="flex flex-wrap gap-2">
        {MEAL_TYPES.map((t) => (
          <Chip key={t} label={MEAL_TYPE_LABELS[t]} selected={value === t} onClick={() => onChange(t)} />
        ))}
      </div>
    </Card>
  );
}

// ───────────────────────────── Buscador ─────────────────────────────

const ACTIONS: { path: string; label: string; icon: IconName; color: string }[] = [
  { path: '/food/photo', label: 'Foto', icon: 'camera', color: 'var(--color-accent)' },
  { path: '/food/barcode', label: 'Código', icon: 'barcode', color: 'var(--color-sky)' },
  { path: '/food/quick', label: 'Rápido', icon: 'flash', color: 'var(--color-coral)' },
  { path: '/food/create', label: 'Crear', icon: 'edit', color: 'var(--color-violet)' },
];

export function FoodSearch() {
  const { query: params } = useRoute();
  const mealType = params.get('mealType');
  const [key] = useState(entryKey);
  useEffect(() => { claimEntry(); }, []);
  const [view] = useState(() => key ? views.get(key) : undefined);
  const restored = useRef(false);
  const [query, setQuery] = useState(view?.text ?? params.get('q') ?? '');
  const [category, setCategory] = useState<DishCategoryKey | null>(view?.category ?? null);
  const field = useRef<HTMLInputElement>(null);
  const [estimateFor, setEstimateFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const trimmed = query.trim();
  const result = useLiveQuery(async () => ({ term: trimmed, rows: trimmed ? await searchFoods(db, trimmed, 60) : [] }), [trimmed]);
  const foods = result?.term === trimmed ? result.rows : undefined;
  const frequent = useLiveQuery(() => listFrequentFoods(db, 8), []);
  const basics = useLiveQuery(() => listBasicFoods(db), []);
  const inCategory = useLiveQuery(() => (category ? listFoodsByCategory(db, category) : Promise.resolve(null)), [category]);

  useEffect(() => {
    if (!view || restored.current || (trimmed ? !foods : !frequent || !basics || (category && !inCategory))) return;
    const frame = requestAnimationFrame(() => { restored.current = true; window.scrollTo(0, view.y); });
    return () => cancelAnimationFrame(frame);
  }, [view, trimmed, foods, frequent, basics, category, inCategory]);
  const remember = () => {
    const id = entryKey();
    if (!id) return;
    if (views.size >= 8 && !views.has(id)) views.delete(views.keys().next().value!);
    views.set(id, { text: query, category, y: window.scrollY });
  };
  const parts = typedPlate(trimmed);
  const correcting = params.get('correct') === '1' && !!photoMemory.current;
  const open = (id: number) => navigate(to('/food/portion', {
    foodId: id, mealType, ...(correcting ? { source: 'photo', fromPhoto: 1 } : {}),
  }));
  const toggleFav = (f: Food) => {
    setError(null);
    void resilient(() => setFavorite(db, f.id, !f.isFavorite)).catch(e => setError(describeError(e)));
  };
  const estimate = async (key: DishCategoryKey, label: string | null) => {
    setError(null);
    try {
      const id = await resilient(() => ensureEstimateFood(db, categoryEstimate(key, label)));
      open(id);
    } catch (e) {
      setError(describeError(e));
    }
  };

  const list = (items: Food[]) => (
    <ul className="flex flex-col divide-y divide-line/50">
      {items.map((f) => (
        <FoodRow key={f.id} food={f} onOpen={() => open(f.id)} onToggleFavorite={() => toggleFav(f)} />
      ))}
    </ul>
  );

  return (
    <Page title={mealType && isMealType(mealType) ? `Agregar · ${MEAL_TYPE_LABELS[mealType]}` : 'Agregar comida'}>
      <div className="food-search-flow" onClickCapture={remember}>
        <div className="food-sticky">
          <div className="food-lookup flex items-center gap-2 rounded-2xl border border-line bg-elevated px-4 focus-within:border-accent">
            <Icon name="search" size={18} className="text-muted" />
            <input
              className="min-w-0 flex-1 bg-transparent py-3.5 text-base text-ink outline-none placeholder:text-muted"
              ref={field}
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setError(null);
                window.scrollTo(0, 0);
                setEstimateFor(null);
              }}
              placeholder="Encebollado, pizza, arroz con pollo…"
              type="search"
              enterKeyHint="search"
              autoCorrect="off"
              aria-label="Buscar alimento o plato"
            />
            {query ? (
              <button type="button" className="tap -mr-3 grid size-11 place-items-center text-muted" onClick={() => { setQuery(''); setEstimateFor(null); setError(null); field.current?.focus(); window.scrollTo(0, 0); }} aria-label="Borrar búsqueda">
                <Icon name="close" size={18} />
              </button>
            ) : null}
          </div>
        </div>
        <Button label="Mis comidas · Platos y recetas" variant="secondary" icon="edit" onClick={() => navigate(to('/food/recipe', { mealType }))} />
        {!trimmed && <ComboPicker mealType={mealType} />}
        {!trimmed && <button type="button" className="tap text-left text-sm font-semibold text-sky" onClick={() => setQuery('mocktail')}>Coctelería sin alcohol →</button>}

        <span className="sr-only" role="status">{trimmed ? foods ? foods.length + ' resultados' : 'Buscando…' : ''}</span>
        {error ? <Notice tone="error" text={error} /> : null}

        {trimmed ? (
          <>
            {parts.length > 0 && <Card icon="meal" title="Revisar por ingredientes">
              <p className="text-sm text-ink">{parts.map(k => ingredients[k][0]).join(' + ')}</p>
              <p className="text-xs text-muted">Puedes cambiar cada ingrediente y sus cantidades de ejemplo antes de registrar.</p>
              <Button label={'Abrir plato (' + parts.length + ')'} onClick={() => navigate(to('/food/recipe', {
                parts: parts.join(','), mealType, photo: correcting ? 1 : null,
              }))} />
            </Card>}
            {foods === undefined ? (
              <div className="flex justify-center py-8"><Spinner /></div>
            ) : foods && foods.length > 0 ? (
              <Card title={`${foods.length} resultado${foods.length === 1 ? '' : 's'}`}>{list(foods)}</Card>
            ) : parts.length ? null : (
              <EmptyState emoji="🔎" title={`No encontré “${trimmed}” en el catálogo`} text="Igual puedo estimar sus calorías si me dices qué tipo de comida es." />
            )}
            <Card
              title={parts.length || (foods && foods.length > 0) ? '¿No es lo que buscas?' : `¿Qué tipo de comida es “${trimmed}”?`}
              emoji="✨"
              subtitle={parts.length ? 'También puedes buscar por tipo de comida' : foods && foods.length > 0 ? `Estima “${trimmed}” por su tipo de comida` : 'Calculo un aproximado y luego ajustas la porción'}
            >
              {estimateFor === trimmed || (!parts.length && (!foods || foods.length === 0)) ? (
                <CategoryGrid compact onPick={(key) => void estimate(key, trimmed)} />
              ) : (
                <Button label="Estimar por tipo de comida" variant="secondary" onClick={() => setEstimateFor(trimmed)} />
              )}
              <div className="flex gap-2">
                <Button label="Solo calorías" variant="ghost" compact icon="flash" onClick={() => navigate(to('/food/quick', { name: trimmed, mealType }))} />
                <Button label="Con su etiqueta" variant="ghost" compact icon="edit" onClick={() => navigate(to('/food/create', { name: trimmed, mealType }))} />
              </div>
            </Card>
          </>
        ) : (
          <>
            <div className="grid grid-cols-4 gap-2">
              {ACTIONS.map((a) => (
                <button
                  key={a.path}
                  type="button"
                  onClick={() => navigate(to(a.path, { mealType }))}
                  className="tap flex flex-col items-center gap-1.5 rounded-2xl border border-line/70 bg-card py-3 transition-transform active:scale-95"
                >
                  <span className="flex h-10 w-10 items-center justify-center rounded-xl" style={{ backgroundColor: `color-mix(in srgb, ${a.color} 16%, transparent)`, color: a.color }}>
                    <Icon name={a.icon} size={22} />
                  </span>
                  <span className="text-xs font-medium text-ink">{a.label}</span>
                </button>
              ))}
            </div>

            {frequent && frequent.length > 0 ? (
              <Card title="Favoritos y recientes" emoji="⭐">{list(frequent)}</Card>
            ) : null}

            <Card title="Explorar por tipo" emoji="🧭" subtitle="Platos típicos con calorías aproximadas">
              <CategoryGrid compact selected={category} onPick={(key) => setCategory(category === key ? null : key)} />
              {category ? (
                <div className="flex flex-col gap-2">
                  {inCategory && inCategory.length > 0 ? list(inCategory) : null}
                  <Button
                    label={`Otro plato de tipo “${DISH_CATEGORIES[category].label.toLowerCase()}”`}
                    variant="secondary"
                    compact
                    onClick={() => void estimate(category, null)}
                  />
                </div>
              ) : null}
            </Card>

            {basics && basics.length > 0 ? (
              <Card title="Alimentos básicos" emoji="🥚" subtitle="Valores exactos por 100 g">{list(basics)}</Card>
            ) : null}
          </>
        )}
      </div>
    </Page>
  );
}

// ───────────────────────────── Porción ─────────────────────────────

const ENTRY_BY_SOURCE: Record<string, EntryMethod> = { photo: 'photo', open_food_facts: 'barcode', local: 'barcode' };

export function FoodPortion() {
  const { query: params } = useRoute();
  const requestedId = Number(params.get('foodId'));
  const foodId = Number.isSafeInteger(requestedId) && requestedId > 0 ? requestedId : 0;
  const history = useLiveQuery(() => portionHistory(db, foodId), [foodId]);
  const food = useLiveQuery(() => getFoodById(db, foodId), [foodId], undefined as Food | null | undefined);
  const [mode, setMode] = useState<'grams' | 'kcal'>('grams');
  const [gramsText, setGramsText] = useState<string | null>(null);
  const [kcalText, setKcalText] = useState('');
  const [portionLabel, setPortionLabel] = useState<string | null>(null);
  const [mealType, setMealType] = useState<MealType>(isMealType(params.get('mealType')) ? (params.get('mealType') as MealType) : defaultMealType());
  const [saving, setSaving] = useState(false);
  const savingRef = useRef(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (food && gramsText === null) {
      setGramsText(String(food.defaultServingG));
      setPortionLabel(food.portions.find((p) => p.grams === food.defaultServingG)?.label ?? food.portions[0]?.label ?? null);
    }
  }, [food, gramsText]);

  if (food === undefined) return <Loading />;
  if (!food) {
    return (
      <Page title="Porción">
        <Notice tone="error" text="Este alimento ya no existe en el catálogo." />
      </Page>
    );
  }

  const kcalInput = parseDecimal(kcalText);
  const grams =
    mode === 'grams'
      ? parseDecimal(gramsText ?? '')
      : food.kcal100g > 0 && kcalInput > 0
        ? Math.round((kcalInput / food.kcal100g) * 1000) / 10
        : Number.NaN;
  const valid = grams > 0 && grams <= 5000;
  const n = nutrientsForGrams(food, valid ? grams : 0);
  if (mode === 'kcal' && valid) n.kcal = Math.round(kcalInput);

  const setGrams = (g: number, label: string | null) => {
    setMode('grams');
    setGramsText(String(g));
    setPortionLabel(label);
  };

  const fromPhoto = params.get('fromPhoto') === '1';
  const estimated = isEstimatedFood(food);
  const combo = combos.find(c => 'dish:' + c[0] === food.seedKey);

  const save = async (addAnother = false) => {
    if (!valid || savingRef.current) return;
    savingRef.current = true;
    setSaving(true);
    setError(null);
    const confidence = params.get('confidence') ? Number(params.get('confidence')) : null;
    try {
      const meal = {
        date: todayLocalISODate(),
        mealType,
        foodId: food.id,
        foodName: food.brand ? `${food.name} (${food.brand})` : food.name,
        grams,
        portionLabel: mode === 'grams' ? portionLabel : null,
        kcal: n.kcal,
        proteinG: n.proteinG,
        carbsG: n.carbsG,
        fatG: n.fatG,
        entryMethod: ENTRY_BY_SOURCE[params.get('source') ?? ''] ?? 'search',
        photoHint: fromPhoto && !photoMemory.current?.mainLogged && params.get('side') !== '1'
          ? plateHint(photoMemory.current) ?? null : null,
        mlConfidence: confidence !== null && confidence >= 0 && confidence <= 1 ? confidence : null,
      } as const;
      const requestId = crypto.randomUUID();
      await resilient(() => recordWithStock(db, [{ foodId: food.id, grams }], requestId, false,
        () => addMeal(db, meal, requestId), confirmAction));
      // Solo ordena favoritos/frecuentes: si falla no debe impedir el registro.
      await resilient(() => markFoodUsed(db, food.id)).catch(() => undefined);
      if (!addAnother) photoMemory.current = null;
      else if (photoMemory.current && meal.photoHint) photoMemory.current.mainLogged = true;
      if (addAnother) navigate(to('/food/photo', { resume: 1, mealType }), { replace: true });
      else navigate('/', { replace: true });
    } catch (e) {
      savingRef.current = false;
      setError(describeError(e));
      setSaving(false);
    }
  };

  return (
    <Page
      title="Porción"
      footer={
        <>
          {error ? <Notice tone="error" text={error} /> : null}
          <Button label={valid ? `Agregar ${n.kcal} kcal` : 'Escribe la cantidad'} disabled={!valid} loading={saving} onClick={() => void save()} />
          {fromPhoto ? (
            <Button label="Agregar y registrar otro de la foto" variant="ghost" compact disabled={!valid || saving} onClick={() => void save(true)} />
          ) : null}
        </>
      }
    >
      <div className="flex items-center gap-3">
        <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-elevated text-3xl" aria-hidden>
          {foodEmoji(food)}
        </span>
        <div className="flex min-w-0 flex-col gap-0.5">
          <h2 className="text-xl font-bold leading-tight text-ink">{food.name}</h2>
          {food.brand ? <p className="text-sm text-muted">{food.brand}</p> : null}
          <p className="text-xs text-muted">
            Por 100 g: {Math.round(food.kcal100g)} kcal · P {formatNumber(food.protein100g, 1)} · C {formatNumber(food.carbs100g, 1)} · G {formatNumber(food.fat100g, 1)}
          </p>
        </div>
      </div>
      <div className="flex flex-col gap-1">
        {params.get('source') === 'open_food_facts' ? <p className="text-xs text-muted">Datos de Open Food Facts (ODbL), guardados en tu catálogo.</p> : null}
        {estimated ? (
          <Notice text="Valor aproximado de un plato típico. Elige el tamaño que más se parezca al tuyo; si conoces las calorías exactas, usa “Sé las calorías”." />
        ) : null}
      </div>
      {combo && <Button label="Ajustar ingredientes por separado" variant="secondary"
        onClick={() => navigate(to('/food/recipe', { parts: combo[3].join(','), total: valid ? grams : null, mealType, photo: fromPhoto ? 1 : null }))} />}
      <MealTypePicker value={mealType} onChange={setMealType} />
      <Card title="Cantidad">
        <div className="flex flex-wrap gap-2">
          <Chip label="Por porción / gramos" selected={mode === 'grams'} onClick={() => setMode('grams')} />
          <Chip label="Sé las calorías" selected={mode === 'kcal'} onClick={() => setMode('kcal')} />
        </div>
        {mode === 'grams' ? (
          <>
            {food.portions.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {food.portions.map((p) => (
                  <Chip key={p.label} label={p.label === `${formatNumber(p.grams)} g` ? p.label : `${p.label} (${formatNumber(p.grams)} g)`} selected={portionLabel === p.label && grams === p.grams} onClick={() => setGrams(p.grams, p.label)} />
                ))}
              </div>
            ) : null}
            {history && history.id === foodId && (
              <div className="flex flex-col gap-1">
                <p className="text-xs text-muted">Mediana de tus últimos {history.count} registros de este alimento. Comprueba la cantidad de hoy.</p>
                <Chip label={'Usar ' + formatNumber(history.grams, 1) + ' g de mi historial'}
                  selected={portionLabel === 'Mi historial' && grams === history.grams}
                  onClick={() => setGrams(history.grams, 'Mi historial')} />
              </div>
            )}
            <NumberField
              label="Gramos"
              value={gramsText ?? ''}
              onChange={(t) => {
                setGramsText(t);
                setPortionLabel(null);
              }}
              suffix="g"
              error={gramsText !== null && gramsText !== '' && !valid ? 'Introduce una cantidad entre 1 y 5000 g.' : null}
            />
            <div className="grid grid-cols-4 gap-2">
              {[-50, -10, 10, 50].map((d) => (
                <Button key={d} label={`${d > 0 ? '+' : '−'}${Math.abs(d)} g`} variant="secondary" compact onClick={() => setGrams(stepGrams(grams, d), null)} />
              ))}
            </div>
          </>
        ) : (
          <NumberField
            label="Calorías de esta porción"
            value={kcalText}
            onChange={setKcalText}
            suffix="kcal"
            hint={valid ? `Equivale a ≈ ${formatNumber(grams, 0)} g de este alimento.` : 'Los macros se calculan en proporción.'}
            autoFocus
          />
        )}
      </Card>
      <Card title={`Aporte: ${n.kcal} kcal`}>
        <MacroTargetsRow proteinG={n.proteinG} carbsG={n.carbsG} fatG={n.fatG} />
      </Card>
    </Page>
  );
}

// ───────────────────────────── Código de barras ─────────────────────────────

const BarcodeScanner = lazy(() => import('../features/food/BarcodeScanner').then(m => ({ default: m.BarcodeScanner })));

type Failure = Extract<BarcodeLookupResult, { status: 'not_found' | 'error' }>;

export function FoodBarcode() {
  const mealType = useRoute().query.get('mealType');
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [manual, setManual] = useState('');
  const lock = useRef(false);
  const photoRef = useRef<HTMLInputElement>(null);

  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => { active.current = false; };
  }, []);

  const handleCode = async (input: string | File) => {
    if (!active.current || lock.current) return;
    lock.current = true;
    let code: string;
    if (typeof input === 'string') code = input;
    else {
      setFailure(null);
      setBusyCode('código en la foto');
      try {
        const { scanBarcodeFromFile } = await import('../features/food/BarcodeScanner');
        code = await scanBarcodeFromFile(input);
        if (!active.current) return;
      } catch {
        setBusyCode(null);
        setFailure({ status: 'error', barcode: '', message: 'No se encontró un código de barras en la foto. Acércate y evita reflejos.', canCreate: false });
        lock.current = false;
        return;
      }
    }
    setBusyCode(code);
    setFailure(null);
    const result: BarcodeLookupResult = await resilient(() => lookupBarcode(db, code), { timeoutMs: 25000 }).catch((e: unknown) => ({
      status: 'error' as const,
      barcode: code,
      message: describeError(e, 'No se pudo buscar el producto.'),
      canCreate: true,
    }));
    if (!active.current) return;
    setBusyCode(null);
    if (result.status === 'found') {
      navigate(to('/food/portion', { foodId: result.food.id, source: result.source, mealType }), { replace: true });
      return;
    }
    lock.current = false;
    setFailure(result);
  };

  const scanAgain = () => {
    setFailure(null);
    lock.current = false;
  };

  const fromPhoto = (file: File | undefined) => {
    if (photoRef.current) photoRef.current.value = '';
    if (file) void handleCode(file);
  };

  return (
    <Page title="Escanear código">
      <div className="relative">
        <BarcodeScanner onDetected={(c) => void handleCode(c)} paused={!!busyCode || !!failure} />
        {busyCode ? (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 rounded-2xl bg-black/60">
            <Spinner />
            <p className="text-white">Buscando {busyCode}…</p>
          </div>
        ) : null}
      </div>
      <p className="text-center text-sm text-muted">
        Primero se busca en tu catálogo (sin conexión). Si no está, se consulta Open Food Facts y se guarda para la próxima vez.
      </p>
      {failure ? (
        <Card title={failure.status === 'not_found' ? 'Producto no encontrado' : 'No se pudo consultar'}>
          <p className="text-sm leading-5 text-ink">{failure.message}</p>
          {failure.barcode ? <p className="text-xs text-muted">Código: {failure.barcode}</p> : null}
          {failure.canCreate ? (
            <Button label="Crear este alimento" icon="edit" onClick={() => navigate(to('/food/create', { barcode: failure.barcode, mealType }), { replace: true })} />
          ) : null}
          <Button label="Escanear otro" variant="secondary" onClick={scanAgain} />
        </Card>
      ) : null}
      <Card title="Otras opciones">
        <Button label="Leer el código desde una foto" disabled={!!busyCode} icon="image" variant="secondary" onClick={() => photoRef.current?.click()} />
        <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={(e) => void fromPhoto(e.target.files?.[0])} />
        <NumberField label="Escribir el código" value={manual} onChange={setManual} integer placeholder="7861234567890" />
        <Button
          label="Buscar"
          variant="secondary"
          disabled={manual.length < 8 || !!busyCode}
          onClick={() => {
            void handleCode(manual);
          }}
        />
      </Card>
    </Page>
  );
}

// ───────────────────────────── Foto de comida ─────────────────────────────

const LOCAL_KEYS = new Set(DISHES.filter(d => d.local).map(d => 'dish:' + d.key));

export function FoodRecipe() {
  const { query } = useRoute();
  const photo = query.get('photo') ? photoMemory.current : null;
  const parts = query.get('parts');
  const total = Number(query.get('total')) || 0;
  const preset = useLiveQuery(async () => {
    const keys = parseParts(parts);
    if (!keys.length) return { parts, total, lines: [] };
    return { parts, total, lines: await loadParts(db, keys, total) };
  }, [parts, total]);
  if (!preset || preset.parts !== parts || preset.total !== total) return <Loading />;
  return <RecipeEditor key={parts + ':' + total} initialLines={preset.lines} photo={photo} onFinish={() => { photoMemory.current = null; }} />;
}

export function FoodPhoto() {
  const { query: params } = useRoute();
  const mealType = params.get('mealType');
  const [result, setResult] = useState<PhotoResult | null>(photoMemory.current);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);

  // El modelo ocupa mucha memoria; en iPhone conviene liberarlo al salir para
  // que Safari no cierre otros procesos (como el de la base de datos).
  const active = useRef(true);
  useEffect(() => {
    active.current = true;
    return () => {
      active.current = false;
      releaseVisionModel('food');
    };
  }, []);

  const analyze = async (photo: CapturedPhoto) => {
    setAnalyzing(true);
    setError(null);
    setPicking(false);
    try {
      const { ranked, sides, agreement } = await recognizePlate(db, photo.canvas);
      if (!active.current) return;
      const r = { previewUrl: photo.previewUrl, ranked, sides, agreement };
      photoMemory.current = r;
      setResult(r);
      if (ranked.length === 0) setPicking(true);
    } catch (e) {
      setError(describeError(e, 'No se pudo analizar la foto.'));
    } finally {
      setAnalyzing(false);
    }
  };

  const choose = async (est: FoodEstimate, score: number | null, side = false) => {
    setOpening(est.seedKey);
    setError(null);
    try {
      const id = await resilient(() => ensureEstimateFood(db, est));
      if (!active.current) return;
      navigate(
        to('/food/portion', { foodId: id, source: 'photo', side: side ? 1 : null, confidence: score !== null ? Math.min(1, score).toFixed(3) : null, mealType, fromPhoto: 1 }),
      );
    } catch (e) {
      setError(describeError(e));
    } finally {
      setOpening(null);
    }
  };

  const retake = () => {
    setError(null);
    photoMemory.current = null;
    setResult(null);
    setPicking(false);
  };

  const [top, ...rest] = result?.ranked ?? [];
  const hint = plateHint(result);
  const signal = signalFor(result?.ranked ?? [], result?.agreement);
  const uncertain = !signal.clear;
  const preference = useLiveQuery(() => photoPreference(db, hint), [hint]);
  const previous = preference && (preference.preferred || preference.total === 1) && preference.key === hint && !result?.mainLogged ? preference.food : null;
  const personal = previous && previous.seedKey !== top?.estimate.seedKey && preference?.preferred;
  const guide = result && !result.mainLogged ? guidedOptions(result.ranked, signal.clear)
    .filter(g => (!personal || g.estimate.seedKey !== previous.seedKey) &&
      !result.sides.some(side => side.estimate.seedKey === g.estimate.seedKey)) : [];
  const guided = new Set(guide.map(g => g.estimate.seedKey));
  const remaining = rest.filter(hit => !guided.has(hit.estimate.seedKey) && (!personal || hit.estimate.seedKey !== previous.seedKey));
  const localMatches = remaining.filter(hit => LOCAL_KEYS.has(hit.estimate.seedKey));
  const others = remaining.filter(hit => !LOCAL_KEYS.has(hit.estimate.seedKey));
  const regional = result && !guide.length ? localSuggestions(result.ranked, 4)
    .filter(e => !guided.has(e.seedKey) && e.seedKey !== previous?.seedKey && !result.sides.some(s => s.estimate.seedKey === e.seedKey)).slice(0, Math.max(0, 3 - localMatches.length)) : [];

  return (
    <Page title="Escanear comida">
      <ModelGate model="food">
        {analyzing ? (
          <div className="flex flex-col items-center gap-4 py-16 text-center">
            <div className="relative flex h-24 w-24 items-center justify-center">
              <span className="absolute inset-0 animate-ping rounded-full bg-accent/20" />
              <span className="text-5xl" aria-hidden>🍽️</span>
            </div>
            <p className="text-base font-semibold text-ink">Reconociendo tu plato…</p>
            <p className="text-sm text-muted">Analizando el plato y sus acompañamientos en tu teléfono.</p>
          </div>
        ) : result ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <button type="button" className="tap shrink-0" aria-label="Analizar una zona de la foto"
                onClick={() => navigate(to('/food/recipe', { mealType, photo: 1 }))}>
                <img src={result.previewUrl} alt="Tu foto" className="h-20 w-20 rounded-2xl object-cover" />
              </button>
              <div className="min-w-0 flex-1">
                <p className="text-lg font-bold text-ink">{top && !uncertain && top.score >= 0.35 ? '¿Es esto?' : 'Confirma el plato'}</p>
                <p className="text-xs leading-4 text-muted">La señal resume la puntuación del modelo. Revisa el nombre y la porción.</p>
              </div>
            </div>

            {uncertain && <Notice text={signal.reason + " Revisa el nombre o selecciona una zona."} />}
            {personal && <Card title="Según tu historial">
              <p className="text-sm text-muted">Elegiste esta opción en {preference?.count} de {preference?.total} ocasiones ante la misma sugerencia. Confirma si coincide hoy.</p>
              <Button label={previous.name} onClick={() => navigate(to('/food/portion',
                { foodId: previous.id, source: 'photo', mealType, fromPhoto: 1 }))} />
              <Button label="Olvidar esta preferencia" variant="ghost" compact onClick={() => {
                if (hint && confirmAction('¿Olvidar las elecciones para esta sugerencia? Se conservarán las comidas del diario.')) {
                  void forgetPreference(db, hint).catch(e => setError(describeError(e)));
                }
              }} />
            </Card>}
            {top ? (
              <EstimateOption ranked={top} ambiguous={uncertain} highlight={!personal && !uncertain} loading={opening === top.estimate.seedKey} onPick={() => void choose(top.estimate, top.score)} />
            ) : null}
            {!result.mainLogged && guide.length > 0 && <section className="rounded-2xl border border-line bg-card p-3">
              <h2 className="font-semibold text-ink">¿Qué lleva tu plato?</h2>
              <p className="mt-1 text-xs leading-4 text-muted">Elige una pista para revisar el plato sugerido. Son ejemplos del catálogo.</p>
              <div className="mt-3 grid grid-cols-2 gap-2">
                {guide.map(({ clue, estimate }) => (
                  <button key={estimate.seedKey} type="button" disabled={!!opening}
                    className="tap flex flex-col gap-1 rounded-xl bg-elevated p-3 text-left"
                    onClick={() => void choose(estimate, null)}>
                    <span className="text-xs text-muted">{clue}</span>
                    <span className="text-sm font-semibold leading-tight text-accent">{estimate.name}</span>
                  </button>
                ))}
              </div>
            </section>}
            <div className="flex flex-wrap gap-2">
              <Button label="Corregir por nombre" variant="secondary" compact icon="search" onClick={() => navigate(to('/food/search', { mealType, correct: 1 }))} />
              <Button label="Elegir partes de la foto" icon="camera" variant="secondary" compact
                onClick={() => navigate(to('/food/recipe', { mealType, photo: 1 }))} />
            </div>
            {!result.mainLogged && <ComboPicker photo={result} mealType={mealType} />}
            {previous && !guided.has(previous.seedKey ?? '') && !personal && !result.ranked.some(hit => hit.estimate.seedKey === previous.seedKey) && (
              <Button variant="secondary" label={'Elegiste antes · ' + previous.name}
                onClick={() => navigate(to('/food/portion', { foodId: previous.id, source: 'photo', mealType, fromPhoto: 1 }))} />
            )}
            {(regional.length > 0 || localMatches.length > 0) && <Card title="Alternativas de Ecuador" emoji="🇪🇨" subtitle="Por tipo de plato. Confirma si coincide.">
              {localMatches.map(hit => <EstimateOption key={hit.estimate.seedKey} ranked={hit} ambiguous={uncertain}
                loading={opening === hit.estimate.seedKey} onPick={() => void choose(hit.estimate, hit.score)} />)}
              {regional.map(e => <EstimateOption key={e.seedKey} ranked={{ estimate: e, score: 0, labels: [] }} compact
                loading={opening === e.seedKey} onPick={() => void choose(e, null)} />)}
            </Card>}
            {result.sides.length > 0 && (
              <Card title="Posibles acompañamientos" subtitle="Sugeridos por zonas. Añádelos solo si el plato principal no los incluye.">
                {result.sides.map(hit => <EstimateOption key={hit.estimate.seedKey} ranked={hit} compact
                  loading={opening === hit.estimate.seedKey} onPick={() => void choose(hit.estimate, hit.score, true)} />)}
              </Card>
            )}
            {others.length > 0 ? (
              <div className="flex flex-col gap-2">
                <p className="px-1 text-xs font-semibold uppercase tracking-wide text-muted">Otras opciones</p>
                {others.map((r) => (
                  <EstimateOption key={r.estimate.seedKey} ranked={r} ambiguous={uncertain} loading={opening === r.estimate.seedKey} onPick={() => void choose(r.estimate, r.score)} />
                ))}
              </div>
            ) : null}


            <Card title="¿No es ninguno?" emoji="🤔" subtitle="Elige el tipo de comida y te doy un aproximado">
              {picking ? (
                <CategoryGrid compact onPick={(key) => void choose(categoryEstimate(key), null)} />
              ) : (
                <Button label="Elegir tipo de comida" variant="secondary" onClick={() => setPicking(true)} />
              )}
              <div className="flex flex-wrap gap-2">
                <Button label="Otra foto" variant="ghost" compact icon="camera" onClick={retake} />
              </div>
            </Card>

            <Notice text="¿Tu plato tiene varias cosas (arroz, carne, ensalada…)? Registra cada una: después de guardar puedes volver a esta foto y agregar la siguiente." />
          </div>
        ) : (
          <div className="flex flex-col gap-3">
            <CameraCapture
              onCaptured={(p) => void analyze(p)}
              hint="Encuadra el plato desde arriba, con buena luz."
              aspect="1 / 1"
              maxSide={640}
              overlay={
                <div className="flex h-full items-center justify-center">
                  <div className="plate-frame" />
                </div>
              }
            />
            <p className="text-center text-xs text-muted">La foto se analiza en tu teléfono y no se guarda ni se envía.</p>
          </div>
        )}
        {error ? <Notice tone="error" text={error} /> : null}
      </ModelGate>
    </Page>
  );
}

function EstimateOption({ ranked, ambiguous, highlight = false, compact = false, loading, onPick }: { ranked: RankedEstimate; ambiguous?: boolean; highlight?: boolean; compact?: boolean; loading: boolean; onPick: () => void }) {
  const { estimate, score } = ranked;
  const typical = typicalPortion(estimate.portions);
  const kcal = nutritionFor(estimate, typical.grams).kcal;
  return (
    <button
      type="button"
      onClick={onPick}
      disabled={loading}
      className={`tap animate-rise flex items-center gap-3 rounded-3xl border text-left transition-transform active:scale-[0.98] ${compact ? 'p-2.5' : 'p-3.5'} ${highlight ? 'border-accent/60 bg-linear-to-br from-accent/15 to-card' : compact ? 'border-line/50 bg-elevated/60' : 'border-line/70 bg-card'}`}
    >
      <span className={`flex shrink-0 items-center justify-center rounded-2xl bg-elevated ${highlight ? 'h-14 w-14 text-3xl' : 'h-11 w-11 text-2xl'}`} aria-hidden>
        {estimate.category.emoji}
      </span>
      <span className="flex min-w-0 flex-1 flex-col gap-1">
        <span className={`font-semibold text-ink ${highlight ? 'text-base' : 'text-[15px]'}`}>{estimate.name}</span>
        <span className="text-xs text-muted">
          ≈ <span className="font-semibold text-ink">{kcal} kcal</span> · {typical.label} ({typical.grams} g)
        </span>
        {compact ? null : (
          <span className="flex flex-wrap items-center gap-2">
            <ConfidenceMeter score={score} ambiguous={ambiguous} />
            {estimate.kind !== 'dish' ? <span className="text-[11px] text-sun">estimado por tipo</span> : null}
          </span>
        )}
      </span>
      {loading ? <Spinner small /> : <Icon name="forward" size={20} className="text-muted" />}
    </button>
  );
}

// ───────────────────────────── Crear alimento ─────────────────────────────

export function FoodCreate() {
  const { query: params } = useRoute();
  const [name, setName] = useState(params.get('name') ?? '');
  const [brand, setBrand] = useState('');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [fiber, setFiber] = useState('');
  const [serving, setServing] = useState('');
  const [barcode, setBarcode] = useState(params.get('barcode') ?? '');
  const attempt = useRef<{ input: string; key: string } | null>(null);
  const inFlight = useRef(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    if (inFlight.current) return;
    const code = normalizeBarcode(barcode);
    if (code && !isValidGtin(code)) {
      setError('El código de barras no es válido.');
      return;
    }
    const servingG = parseDecimal(serving);
    const food: NewFood = {
      name: name.trim(),
      brand: brand.trim() || null,
      source: 'user',
      category: 'personal',
      barcode: code || null,
      kcal100g: parseDecimal(kcal),
      protein100g: parseDecimal(protein),
      carbs100g: parseDecimal(carbs),
      fat100g: parseDecimal(fat),
      fiber100g: fiber ? parseDecimal(fiber) : null,
      portions: servingG > 0 ? [{ label: '1 porción', grams: servingG }, { label: '100 g', grams: 100 }] : [{ label: '100 g', grams: 100 }],
    };
    const invalid = validateNewFood(food);
    if (invalid) {
      setError(invalid);
      return;
    }
    setSaving(true);
    setError(null);
    try {
      inFlight.current = true;
      const input = JSON.stringify(food);
      if (attempt.current?.input !== input) attempt.current = { input, key: 'user:' + crypto.randomUUID() };
      food.seedKey = attempt.current.key;
      const id = await resilient(() => insertFood(db, food));
      navigate(to('/food/portion', { foodId: id, mealType: params.get('mealType') }), { replace: true });
    } catch (e) {
      inFlight.current = false;
      setError(describeError(e));
      setSaving(false);
    }
  };

  return (
    <Page
      title="Crear alimento"
      footer={
        <>
          {error ? <Notice tone="error" text={error} /> : null}
          <Button label="Guardar alimento" loading={saving} onClick={() => void save()} />
        </>
      }
    >
      <Notice text="Copia los valores de la tabla nutricional del envase, siempre por 100 g." />
      <Card title="Producto">
        <TextField label="Nombre" value={name} onChange={setName} placeholder="Yogur de fresa" />
        <TextField label="Marca (opcional)" value={brand} onChange={setBrand} />
        <NumberField label="Código de barras (opcional)" value={barcode} onChange={setBarcode} integer />
      </Card>
      <Card title="Por 100 g">
        <NumberField label="Calorías" value={kcal} onChange={setKcal} suffix="kcal" />
        <NumberField label="Proteína" value={protein} onChange={setProtein} suffix="g" />
        <NumberField label="Carbohidratos" value={carbs} onChange={setCarbs} suffix="g" />
        <NumberField label="Grasas" value={fat} onChange={setFat} suffix="g" />
        <NumberField label="Fibra (opcional)" value={fiber} onChange={setFiber} suffix="g" />
      </Card>
      <Card title="Porción habitual (opcional)">
        <NumberField label="Gramos por porción" value={serving} onChange={setServing} suffix="g" placeholder="150" />
      </Card>
    </Page>
  );
}

// ───────────────────────────── Registro rápido ─────────────────────────────

export function FoodQuick() {
  const { query: params } = useRoute();
  const [name, setName] = useState(params.get('name') ?? '');
  const [kcal, setKcal] = useState('');
  const [protein, setProtein] = useState('');
  const [carbs, setCarbs] = useState('');
  const [fat, setFat] = useState('');
  const [mealType, setMealType] = useState<MealType>(isMealType(params.get('mealType')) ? (params.get('mealType') as MealType) : defaultMealType());
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const inFlight = useRef(false);
  const optional = (t: string) => (t.trim() === '' ? 0 : parseDecimal(t));

  const save = async () => {
    if (inFlight.current) return;
    const k = parseDecimal(kcal);
    const [p, c, f] = [optional(protein), optional(carbs), optional(fat)];
    if (!(k > 0 && k <= 5000)) return setError('Introduce las calorías (entre 1 y 5000 kcal).');
    if (![p, c, f].every((n) => Number.isFinite(n) && n >= 0)) return setError('Los macros deben ser números positivos.');
    const macroKcal = p * 4 + c * 4 + f * 9;
    if (macroKcal > k * 1.3 + 20) return setError(`Los macros suman ≈ ${Math.round(macroKcal)} kcal, bastante más que las calorías indicadas. Revísalos.`);
    inFlight.current = true;
    setSaving(true);
    setError(null);
    try {
      const requestId = crypto.randomUUID();
      await resilient(() => addMeal(db, {
        date: todayLocalISODate(),
        mealType,
        foodId: null,
        foodName: name.trim() || 'Registro rápido',
        grams: null,
        kcal: Math.round(k),
        proteinG: p,
        carbsG: c,
        fatG: f,
        entryMethod: 'quick_add',
      }, requestId));
      navigate('/', { replace: true });
    } catch (e) {
      inFlight.current = false;
      setError(describeError(e));
      setSaving(false);
    }
  };

  return (
    <Page
      title="Registro rápido"
      footer={
        <>
          {error ? <Notice tone="error" text={error} /> : null}
          <Button label="Agregar" loading={saving} onClick={() => void save()} />
        </>
      }
    >
      <MealTypePicker value={mealType} onChange={setMealType} />
      <Card title="¿Qué comiste?">
        <TextField label="Descripción (opcional)" value={name} onChange={setName} placeholder="Almuerzo en restaurante" />
        <NumberField label="Calorías" value={kcal} onChange={setKcal} suffix="kcal" autoFocus />
      </Card>
      <Card title="Macros (opcional)">
        <NumberField label="Proteína" value={protein} onChange={setProtein} suffix="g" />
        <NumberField label="Carbohidratos" value={carbs} onChange={setCarbs} suffix="g" />
        <NumberField label="Grasas" value={fat} onChange={setFat} suffix="g" />
      </Card>
    </Page>
  );
}
