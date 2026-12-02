import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useRef, useState } from 'react';

import { Icon, type IconName } from '../components/Icon';
import { Button, Card, Chip, Loading, Notice, NumberField, Page, Spinner, TextField } from '../components/ui';
import { todayLocalISODate } from '../core/dateUtils';
import { db } from '../db/db';
import { describeError, resilient } from '../db/resilience';
import type { EntryMethod, Food, MealType } from '../db/models';
import { addMeal, getFoodById, insertFood, markFoodUsed, searchFoods, setFavorite, validateNewFood, type NewFood } from '../db/repositories';
import { BarcodeScanner, scanBarcodeFromFile } from '../features/food/BarcodeScanner';
import { MacroTargetsRow } from '../features/plan/MacroTargetsRow';
import { CameraCapture, type CapturedPhoto } from '../features/vision/CameraCapture';
import { ModelGate } from '../features/vision/ModelGate';
import { formatNumber } from '../lib/format';
import { MEAL_TYPES, MEAL_TYPE_LABELS, defaultMealType, nutrientsForGrams, parseDecimal, stepGrams } from '../lib/nutrition';
import { navigate, to, useRoute } from '../router';
import { lookupBarcode, matchPredictions, type BarcodeLookupResult, type FoodSuggestion } from '../services/foodLookup';
import { isValidGtin, normalizeBarcode } from '../services/openFoodFacts';
import { classifyFood } from '../services/vision/foodRecognition';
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

const ACTIONS: { path: string; label: string; icon: IconName }[] = [
  { path: '/food/barcode', label: 'Código', icon: 'barcode' },
  { path: '/food/photo', label: 'Foto', icon: 'camera' },
  { path: '/food/quick', label: 'Rápido', icon: 'flash' },
  { path: '/food/create', label: 'Crear', icon: 'edit' },
];

export function FoodSearch() {
  const { query: params } = useRoute();
  const [query, setQuery] = useState(params.get('q') ?? '');
  const foods = useLiveQuery(() => searchFoods(db, query, 60), [query]);

  return (
    <Page title="Agregar comida">
      <div className="grid grid-cols-4 gap-2">
        {ACTIONS.map((a) => (
          <button key={a.path} type="button" onClick={() => navigate(a.path)} className="tap flex flex-col items-center gap-1 rounded-xl border border-line bg-card py-3 active:opacity-80">
            <Icon name={a.icon} className="text-accent" />
            <span className="text-xs text-ink">{a.label}</span>
          </button>
        ))}
      </div>
      <div className="flex items-center gap-2 rounded-xl border border-line bg-elevated px-4 focus-within:border-accent">
        <Icon name="search" size={18} className="text-muted" />
        <input
          className="min-w-0 flex-1 bg-transparent py-3 text-base text-ink outline-none placeholder:text-muted"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar: pollo, arroz, avena…"
          type="search"
          enterKeyHint="search"
          autoCorrect="off"
          aria-label="Buscar alimento"
        />
      </div>
      {!query && (foods?.length ?? 0) > 0 ? <p className="text-xs font-semibold uppercase tracking-wide text-muted">Favoritos y frecuentes primero</p> : null}
      {foods === undefined ? (
        <div className="flex justify-center py-8"><Spinner /></div>
      ) : foods.length === 0 ? (
        <div className="flex flex-col items-center gap-3 py-10">
          <p className="text-center text-sm text-muted">No hay resultados para “{query}” en el catálogo local.</p>
          <div className="flex w-full flex-col gap-2">
            <Button label="Registrar solo las calorías" icon="flash" onClick={() => navigate(to('/food/quick', { name: query, mealType: params.get('mealType') }))} />
            <Button label={`Crear “${query}” con su tabla nutricional`} variant="secondary" onClick={() => navigate(to('/food/create', { name: query }))} />
          </div>
          <p className="text-center text-xs text-muted">O prueba con otra palabra: arroz, pollo, papa, huevo…</p>
        </div>
      ) : (
        <ul className="divide-y divide-line">
          {foods.map((f) => (
            <li key={f.id} className="flex items-center gap-3 py-3">
              <button type="button" className="tap flex min-w-0 flex-1 flex-col text-left" onClick={() => navigate(to('/food/portion', { foodId: f.id, mealType: params.get('mealType') }))}>
                <span className="truncate text-base text-ink">{f.name}</span>
                <span className="text-xs text-muted">
                  {Math.round(f.kcal100g)} kcal · P {formatNumber(f.protein100g, 1)} · C {formatNumber(f.carbs100g, 1)} · G {formatNumber(f.fat100g, 1)} por 100 g
                </span>
              </button>
              <button
                type="button"
                onClick={() => void setFavorite(db, f.id, !f.isFavorite)}
                className={`tap p-1 ${f.isFavorite ? 'text-warn' : 'text-muted'}`}
                aria-label={f.isFavorite ? 'Quitar de favoritos' : 'Añadir a favoritos'}
                aria-pressed={f.isFavorite}
              >
                <Icon name="star" size={20} filled={f.isFavorite} />
              </button>
            </li>
          ))}
        </ul>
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
      setPortionLabel(food.portions[0]?.label ?? null);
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

  const save = async () => {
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
      navigate('/', { replace: true });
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
        </>
      }
    >
      <div className="flex flex-col gap-1">
        <h2 className="text-xl font-bold text-ink">{food.name}</h2>
        {food.brand ? <p className="text-sm text-muted">{food.brand}</p> : null}
        <p className="text-sm text-muted">
          Por 100 g: {Math.round(food.kcal100g)} kcal · P {formatNumber(food.protein100g, 1)} · C {formatNumber(food.carbs100g, 1)} · G {formatNumber(food.fat100g, 1)}
        </p>
        {params.get('source') === 'open_food_facts' ? <p className="text-xs text-muted">Datos de Open Food Facts (ODbL), guardados en tu catálogo.</p> : null}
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

export function FoodPhoto() {
  const [analyzing, setAnalyzing] = useState(false);
  const [suggestions, setSuggestions] = useState<FoodSuggestion[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  // El modelo ocupa mucha memoria; en iPhone conviene liberarlo al salir para
  // que Safari no cierre otros procesos (como el de la base de datos).
  useEffect(() => () => releaseVisionModel('food'), []);

  const analyze = async (photo: CapturedPhoto) => {
    setAnalyzing(true);
    setError(null);
    try {
      const predictions = await classifyFood(db, photo.canvas);
      setSuggestions(await matchPredictions(db, predictions));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo analizar la foto.');
    } finally {
      setAnalyzing(false);
    }
  };

  const choose = (s: FoodSuggestion) => {
    if (s.match) {
      navigate(to('/food/portion', { foodId: s.match.id, source: 'photo', confidence: s.prediction.score.toFixed(3) }), { replace: true });
    } else {
      navigate(to('/food/search', { q: s.translated.query || s.prediction.label }), { replace: true });
    }
  };

  return (
    <Page title="Reconocer comida">
      <ModelGate model="food">
        {analyzing ? (
          <div className="flex flex-col items-center gap-3 py-16">
            <Spinner />
            <p className="text-sm text-muted">Analizando en tu teléfono…</p>
          </div>
        ) : suggestions ? (
          <div className="flex flex-col gap-4">
            <h2 className="text-lg font-semibold text-ink">¿Cuál de estos es?</h2>
            {suggestions.length === 0 ? (
              <Notice text="No reconocimos ningún alimento con suficiente confianza. Prueba con otra foto o búscalo manualmente." />
            ) : (
              suggestions.map((s) => (
                <button key={s.prediction.index} type="button" onClick={() => choose(s)} className="tap flex items-center gap-3 rounded-2xl border border-line bg-card p-4 text-left active:opacity-80">
                  <span className="flex flex-1 flex-col gap-0.5">
                    <span className="text-base font-semibold text-ink">{s.match ? s.match.name : s.prediction.label}</span>
                    <span className="text-xs text-muted">
                      Modelo: “{s.prediction.label}” · {Math.round(s.prediction.score * 100)} % de confianza
                    </span>
                    {!s.match ? <span className="text-xs text-warn">No está en tu catálogo: toca para buscar alternativas.</span> : null}
                  </span>
                  <Icon name={s.match ? 'forward' : 'search'} size={20} className="text-muted" />
                </button>
              ))
            )}
            <Notice text="Las sugerencias son orientativas. En el siguiente paso ajusta la porción (gramos, tazas, palmas o calorías)." />
            <Button label="Tomar otra foto" variant="secondary" icon="camera" onClick={() => setSuggestions(null)} />
            <Button label="Buscar manualmente" variant="ghost" onClick={() => navigate('/food/search', { replace: true })} />
          </div>
        ) : (
          <Card title="Foto del plato">
            <CameraCapture
              onCaptured={(p) => void analyze(p)}
              hint="Encuadra un solo alimento o plato, desde arriba y con buena luz."
              aspect="1 / 1"
              maxSide={640}
              overlay={
                <div className="flex h-full items-center justify-center">
                  <div className="h-3/4 w-3/4 rounded-3xl border-2 border-dashed border-accent" />
                </div>
              }
            />
          </Card>
        )}
        {error ? <Notice tone="error" text={error} /> : null}
      </ModelGate>
    </Page>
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
