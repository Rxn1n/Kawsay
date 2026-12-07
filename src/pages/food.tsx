import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';

import { Icon, type IconName } from '../components/Icon';
import { Button, Card, Chip, EmptyState, Loading, Notice, NumberField, Page, Spinner, TextField } from '../components/ui';
import { DISH_CATEGORIES, type DishCategoryKey } from '../data/dishCategories';
import { todayLocalISODate } from '../core/dateUtils';
import { db } from '../db/db';
import { describeError, resilient } from '../db/resilience';
import type { EntryMethod, Food, MealType } from '../db/models';
import { addMeal, getFoodById, insertFood, listBasicFoods, listFrequentFoods, markFoodUsed, searchFoods, setFavorite, validateNewFood, type NewFood } from '../db/repositories';
import { CategoryGrid, ConfidenceMeter, FoodRow, foodEmoji } from '../features/food/FoodUI';
import { categoryEstimate, localSuggestions, nutritionFor, typicalPortion, type FoodEstimate, type RankedEstimate } from '../features/food/estimate';
import { BarcodeScanner, scanBarcodeFromFile } from '../features/food/BarcodeScanner';
import { MacroTargetsRow } from '../features/plan/MacroTargetsRow';
import { CameraCapture, type CapturedPhoto } from '../features/vision/CameraCapture';
import { ModelGate } from '../features/vision/ModelGate';
import { formatNumber } from '../lib/format';
import { MEAL_TYPES, MEAL_TYPE_LABELS, defaultMealType, nutrientsForGrams, parseDecimal, stepGrams } from '../lib/nutrition';
import { navigate, to, useRoute } from '../router';
import { ensureEstimateFood, isEstimatedFood, listFoodsByCategory } from '../services/estimateFoods';
import { lookupBarcode, type BarcodeLookupResult } from '../services/foodLookup';
import { isValidGtin, normalizeBarcode } from '../services/openFoodFacts';
import { recognizeDishes } from '../services/vision/foodRecognition';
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
  const [query, setQuery] = useState(params.get('q') ?? '');
  const [category, setCategory] = useState<DishCategoryKey | null>(null);
  const [estimateFor, setEstimateFor] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const trimmed = query.trim();
  const foods = useLiveQuery(() => (trimmed ? searchFoods(db, trimmed, 60) : Promise.resolve(null)), [trimmed]);
  const frequent = useLiveQuery(() => listFrequentFoods(db, 8), []);
  const basics = useLiveQuery(() => listBasicFoods(db), []);
  const inCategory = useLiveQuery(() => (category ? listFoodsByCategory(db, category) : Promise.resolve(null)), [category]);

  const open = (id: number) => navigate(to('/food/portion', { foodId: id, mealType }));
  const toggleFav = (f: Food) => void setFavorite(db, f.id, !f.isFavorite);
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
    <Page title={mealType && isMealType(mealType) ? `Agregar al ${MEAL_TYPE_LABELS[mealType].toLowerCase()}` : 'Agregar comida'}>
      <div className="flex items-center gap-2 rounded-2xl border border-line bg-elevated px-4 focus-within:border-accent">
        <Icon name="search" size={18} className="text-muted" />
        <input
          className="min-w-0 flex-1 bg-transparent py-3.5 text-base text-ink outline-none placeholder:text-muted"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setEstimateFor(null);
          }}
          placeholder="Encebollado, pizza, arroz con pollo…"
          type="search"
          enterKeyHint="search"
          autoCorrect="off"
          aria-label="Buscar alimento o plato"
        />
        {query ? (
          <button type="button" className="tap p-1 text-muted" onClick={() => setQuery('')} aria-label="Borrar búsqueda">
            <Icon name="close" size={18} />
          </button>
        ) : null}
      </div>

      {error ? <Notice tone="error" text={error} /> : null}

      {trimmed ? (
        <>
          {foods === undefined ? (
            <div className="flex justify-center py-8"><Spinner /></div>
          ) : foods && foods.length > 0 ? (
            <Card title={`${foods.length} resultado${foods.length === 1 ? '' : 's'}`}>{list(foods)}</Card>
          ) : (
            <EmptyState emoji="🔎" title={`No encontré “${trimmed}” en el catálogo`} text="Igual puedo estimar sus calorías si me dices qué tipo de comida es." />
          )}
          <Card
            title={foods && foods.length > 0 ? '¿No es lo que buscas?' : `¿Qué tipo de comida es “${trimmed}”?`}
            emoji="✨"
            subtitle={foods && foods.length > 0 ? `Estima “${trimmed}” por su tipo de comida` : 'Calculo un aproximado y luego ajustas la porción'}
          >
            {estimateFor === trimmed || !foods || foods.length === 0 ? (
              <CategoryGrid compact onPick={(key) => void estimate(key, trimmed)} />
            ) : (
              <Button label="Estimar por tipo de comida" variant="secondary" onClick={() => setEstimateFor(trimmed)} />
            )}
            <div className="flex gap-2">
              <Button label="Solo calorías" variant="ghost" compact icon="flash" onClick={() => navigate(to('/food/quick', { name: trimmed, mealType }))} />
              <Button label="Con su etiqueta" variant="ghost" compact icon="edit" onClick={() => navigate(to('/food/create', { name: trimmed }))} />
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
    </Page>
  );
}

// ───────────────────────────── Porción ─────────────────────────────

const ENTRY_BY_SOURCE: Record<string, EntryMethod> = { photo: 'photo', open_food_facts: 'barcode', local: 'barcode' };

export function FoodPortion() {
  const { query: params } = useRoute();
  const foodId = Number(params.get('foodId'));
  const food = useLiveQuery(() => getFoodById(db, foodId), [foodId], undefined as Food | null | undefined);
  const [mode, setMode] = useState<'grams' | 'kcal'>('grams');
  const [gramsText, setGramsText] = useState<string | null>(null);
  const [kcalText, setKcalText] = useState('');
  const [portionLabel, setPortionLabel] = useState<string | null>(null);
  const [mealType, setMealType] = useState<MealType>(isMealType(params.get('mealType')) ? (params.get('mealType') as MealType) : defaultMealType());
  const [saving, setSaving] = useState(false);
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

  const save = async (addAnother = false) => {
    if (!valid) return;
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
        mlConfidence: confidence !== null && confidence >= 0 && confidence <= 1 ? confidence : null,
      } as const;
      await resilient(() => addMeal(db, meal));
      // Solo ordena favoritos/frecuentes: si falla no debe impedir el registro.
      await resilient(() => markFoodUsed(db, food.id)).catch(() => undefined);
      if (addAnother) navigate(to('/food/photo', { resume: 1, mealType }), { replace: true });
      else navigate('/', { replace: true });
    } catch (e) {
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

type Failure = Extract<BarcodeLookupResult, { status: 'not_found' | 'error' }>;

export function FoodBarcode() {
  const [busyCode, setBusyCode] = useState<string | null>(null);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [manual, setManual] = useState('');
  const lock = useRef(false);
  const photoRef = useRef<HTMLInputElement>(null);

  const handleCode = async (code: string) => {
    if (lock.current) return;
    lock.current = true;
    setBusyCode(code);
    setFailure(null);
    const result: BarcodeLookupResult = await resilient(() => lookupBarcode(db, code), { timeoutMs: 25000 }).catch((e: unknown) => ({
      status: 'error' as const,
      barcode: code,
      message: describeError(e, 'No se pudo buscar el producto.'),
      canCreate: true,
    }));
    setBusyCode(null);
    if (result.status === 'found') {
      navigate(to('/food/portion', { foodId: result.food.id, source: result.source }), { replace: true });
      return;
    }
    setFailure(result);
  };

  const scanAgain = () => {
    setFailure(null);
    lock.current = false;
  };

  const fromPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      lock.current = false;
      await handleCode(await scanBarcodeFromFile(file));
    } catch {
      setFailure({ status: 'error', barcode: '', message: 'No se encontró un código de barras en la foto. Acércate y evita reflejos.', canCreate: false });
    } finally {
      if (photoRef.current) photoRef.current.value = '';
    }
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
            <Button label="Crear este alimento" icon="edit" onClick={() => navigate(to('/food/create', { barcode: failure.barcode }), { replace: true })} />
          ) : null}
          <Button label="Escanear otro" variant="secondary" onClick={scanAgain} />
        </Card>
      ) : null}
      <Card title="Otras opciones">
        <Button label="Leer el código desde una foto" icon="image" variant="secondary" onClick={() => photoRef.current?.click()} />
        <input ref={photoRef} type="file" accept="image/*" className="hidden" onChange={(e) => void fromPhoto(e.target.files?.[0])} />
        <NumberField label="Escribir el código" value={manual} onChange={setManual} integer placeholder="7861234567890" />
        <Button
          label="Buscar"
          variant="secondary"
          disabled={manual.length < 8 || !!busyCode}
          onClick={() => {
            lock.current = false;
            void handleCode(manual);
          }}
        />
      </Card>
    </Page>
  );
}

// ───────────────────────────── Foto de comida ─────────────────────────────

interface PhotoResult {
  previewUrl: string;
  ranked: RankedEstimate[];
}

/** Último análisis, para volver a él tras registrar un alimento del plato. */
let lastPhoto: PhotoResult | null = null;

export function FoodPhoto() {
  const { query: params } = useRoute();
  const mealType = params.get('mealType');
  const [result, setResult] = useState<PhotoResult | null>(params.get('resume') ? lastPhoto : null);
  const [analyzing, setAnalyzing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [picking, setPicking] = useState(false);
  const [opening, setOpening] = useState<string | null>(null);

  // El modelo ocupa mucha memoria; en iPhone conviene liberarlo al salir para
  // que Safari no cierre otros procesos (como el de la base de datos).
  useEffect(() => () => releaseVisionModel('food'), []);

  const analyze = async (photo: CapturedPhoto) => {
    setAnalyzing(true);
    setError(null);
    setPicking(false);
    try {
      const ranked = await recognizeDishes(db, photo.canvas);
      const r = { previewUrl: photo.previewUrl, ranked };
      lastPhoto = r;
      setResult(r);
      if (ranked.length === 0) setPicking(true);
    } catch (e) {
      setError(describeError(e, 'No se pudo analizar la foto.'));
    } finally {
      setAnalyzing(false);
    }
  };

  const choose = async (est: FoodEstimate, score: number | null) => {
    setOpening(est.seedKey);
    setError(null);
    try {
      const id = await resilient(() => ensureEstimateFood(db, est));
      navigate(
        to('/food/portion', { foodId: id, source: 'photo', confidence: score !== null ? Math.min(1, score).toFixed(3) : null, mealType, fromPhoto: 1 }),
      );
    } catch (e) {
      setError(describeError(e));
    } finally {
      setOpening(null);
    }
  };

  const retake = () => {
    lastPhoto = null;
    setResult(null);
    setPicking(false);
  };

  const [top, ...others] = result?.ranked ?? [];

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
            <p className="text-sm text-muted">Comparando con más de 2 000 comidas, sin salir de tu teléfono.</p>
          </div>
        ) : result ? (
          <div className="flex flex-col gap-4">
            <div className="flex items-center gap-3">
              <img src={result.previewUrl} alt="Tu foto" className="h-20 w-20 rounded-2xl object-cover" />
              <div className="min-w-0 flex-1">
                <p className="text-lg font-bold text-ink">{top ? '¿Es esto?' : 'No estoy seguro'}</p>
                <p className="text-xs leading-4 text-muted">Toca la opción correcta y ajusta el tamaño de la porción.</p>
              </div>
            </div>

            {top ? (
              <EstimateOption ranked={top} highlight loading={opening === top.estimate.seedKey} onPick={() => void choose(top.estimate, top.score)} />
            ) : null}
            {others.length > 0 ? (
              <div className="flex flex-col gap-2">
                <p className="px-1 text-xs font-semibold uppercase tracking-wide text-muted">Otras opciones</p>
                {others.map((r) => (
                  <EstimateOption key={r.estimate.seedKey} ranked={r} loading={opening === r.estimate.seedKey} onPick={() => void choose(r.estimate, r.score)} />
                ))}
              </div>
            ) : null}

            {result.ranked.length > 0 && localSuggestions(result.ranked).length > 0 ? (
              <Card title="¿Es un plato típico?" emoji="🇪🇨" subtitle="Platos de aquí que se parecen a lo que veo">
                <div className="flex flex-col gap-2">
                  {localSuggestions(result.ranked).map((e) => (
                    <EstimateOption key={e.seedKey} ranked={{ estimate: e, score: 0, labels: [] }} compact loading={opening === e.seedKey} onPick={() => void choose(e, null)} />
                  ))}
                </div>
              </Card>
            ) : null}

            <Card title="¿No es ninguno?" emoji="🤔" subtitle="Elige el tipo de comida y te doy un aproximado">
              {picking ? (
                <CategoryGrid compact onPick={(key) => void choose(categoryEstimate(key), null)} />
              ) : (
                <Button label="Elegir tipo de comida" variant="secondary" onClick={() => setPicking(true)} />
              )}
              <div className="flex flex-wrap gap-2">
                <Button label="Buscar por nombre" variant="ghost" compact icon="search" onClick={() => navigate(to('/food/search', { mealType }))} />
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
                  <div className="h-3/4 w-3/4 rounded-[40px] border-2 border-dashed border-accent/80" />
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

function EstimateOption({ ranked, highlight = false, compact = false, loading, onPick }: { ranked: RankedEstimate; highlight?: boolean; compact?: boolean; loading: boolean; onPick: () => void }) {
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
            <ConfidenceMeter score={score} />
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
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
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
      const id = await resilient(() => insertFood(db, food));
      navigate(to('/food/portion', { foodId: id }), { replace: true });
    } catch (e) {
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
  const optional = (t: string) => (t.trim() === '' ? 0 : parseDecimal(t));

  const save = async () => {
    const k = parseDecimal(kcal);
    const [p, c, f] = [optional(protein), optional(carbs), optional(fat)];
    if (!(k > 0 && k <= 5000)) return setError('Introduce las calorías (entre 1 y 5000 kcal).');
    if (![p, c, f].every((n) => Number.isFinite(n) && n >= 0)) return setError('Los macros deben ser números positivos.');
    const macroKcal = p * 4 + c * 4 + f * 9;
    if (macroKcal > k * 1.3 + 20) return setError(`Los macros suman ≈ ${Math.round(macroKcal)} kcal, bastante más que las calorías indicadas. Revísalos.`);
    setSaving(true);
    setError(null);
    try {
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
      }));
      navigate('/', { replace: true });
    } catch (e) {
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
