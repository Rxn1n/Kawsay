import { watchKage } from './services/kageSync';
import { useLiveQuery } from 'dexie-react-hooks';
import { lazy, Suspense, useEffect, useState, type ComponentType } from 'react';

import { ErrorBoundary, GlobalErrorToast } from './components/ErrorBoundary';
import { TabBar } from './components/TabBar';
import { Button, Loading, Notice, Page } from './components/ui';
import { db } from './db/db';
import { getProfile } from './db/repositories';
import { describeError, resilient, watchConnection } from './db/resilience';
import { initDatabase } from './db/seed';
import { OnboardingProvider } from './features/onboarding/OnboardingContext';
import { requestPersistentStorage } from './lib/platform';
import { forgetFoodPhoto } from './features/food/photoMemory';
import { navigate, useRoute } from './router';

const Dashboard = lazy(() => import('./pages/Dashboard').then(m => ({ default: m.Dashboard })));
const BodyManual = lazy(() => import('./pages/bodyPages').then(m => ({ default: m.BodyManual })));
const BodyPhoto = lazy(() => import('./pages/bodyPages').then(m => ({ default: m.BodyPhoto })));
const Body = lazy(() => import('./pages/Body').then(m => ({ default: m.Body })));
const Journal = lazy(() => import('./pages/Journal'));
const Storage = lazy(() => import('./pages/Storage'));
const Assistant = lazy(() => import('./pages/Assistant'));
const Reminders = lazy(() => import('./pages/Reminders'));
const WeekView = lazy(() => import('./pages/WeekView'));
const Pantry = lazy(() => import('./pages/Pantry'));
const Planner = lazy(() => import('./pages/Planner').then(m => ({ default: m.Planner })));
const Settings = lazy(() => import('./pages/Settings').then(m => ({ default: m.Settings })));
const FoodBarcode = lazy(() => import('./pages/food').then(m => ({ default: m.FoodBarcode })));
const FoodCreate = lazy(() => import('./pages/food').then(m => ({ default: m.FoodCreate })));
const FoodPhoto = lazy(() => import('./pages/food').then(m => ({ default: m.FoodPhoto })));
const FoodRecipe = lazy(() => import('./pages/food').then(m => ({ default: m.FoodRecipe })));
const FoodPortion = lazy(() => import('./pages/food').then(m => ({ default: m.FoodPortion })));
const FoodQuick = lazy(() => import('./pages/food').then(m => ({ default: m.FoodQuick })));
const FoodSearch = lazy(() => import('./pages/food').then(m => ({ default: m.FoodSearch })));

const Welcome = lazy(() => import('./pages/onboarding').then(m => ({ default: m.Welcome })));
const Basics = lazy(() => import('./pages/onboarding').then(m => ({ default: m.Basics })));
const Activity = lazy(() => import('./pages/onboarding').then(m => ({ default: m.Activity })));
const BodyFat = lazy(() => import('./pages/onboarding').then(m => ({ default: m.BodyFat })));
const GoalStep = lazy(() => import('./pages/onboarding').then(m => ({ default: m.GoalStep })));

const TAB_ROUTES: Record<string, ComponentType> = {
  '/': Dashboard,
  '/body': Body,
  '/settings': Settings,
};

const Kage = lazy(() => import('./pages/Kage'));
const Progress = lazy(() => import('./pages/Progress'));

const ROUTES: Record<string, ComponentType> = {
  '/journal': Journal,
  '/storage': Storage,
  '/assistant': Assistant,
  '/reminders': Reminders,
  '/week': WeekView,
  '/pantry': Pantry,
  '/planner': Planner,
  '/kage': Kage,
  '/progress': Progress,
  '/food/search': FoodSearch,
  '/food/portion': FoodPortion,
  '/food/barcode': FoodBarcode,
  '/food/photo': FoodPhoto,
  '/food/recipe': FoodRecipe,
  '/food/create': FoodCreate,
  '/food/quick': FoodQuick,
  '/body/manual': BodyManual,
  '/body/photo': BodyPhoto,
};

const ONBOARDING_ROUTES: Record<string, ComponentType> = {
  '/onboarding': Welcome,
  '/onboarding/basics': Basics,
  '/onboarding/activity': Activity,
  '/onboarding/body-fat': BodyFat,
  '/onboarding/goal': GoalStep,
};

function Router() {
  const { path, query } = useRoute();
  useEffect(() => {
    const needsPhoto = (path === '/food/portion' && query.has('fromPhoto')) ||
      (path === '/food/search' && query.has('correct')) ||
      (path === '/food/recipe' && query.has('photo')) || path === '/food/photo';
    if (!needsPhoto) forgetFoodPhoto();
  }, [path, query]);
  const profile = useLiveQuery(() => getProfile(db), [], 'loading' as const);
  const onboarded = profile !== 'loading' && !!profile?.onboardingDone;
  const inOnboarding = path.startsWith('/onboarding');

  // Redirecciones según haya perfil o no.
  useEffect(() => {
    if (profile === 'loading') return;
    if (!onboarded && !inOnboarding) navigate('/onboarding', { replace: true });
    if (onboarded && inOnboarding) navigate('/', { replace: true });
  }, [profile, onboarded, inOnboarding]);

  if (profile === 'loading') return <Loading />;
  if (!onboarded) {
    const Step = ONBOARDING_ROUTES[path] ?? Welcome;
    return <Suspense fallback={<Loading />}><Step /></Suspense>;
  }
  const Tab = TAB_ROUTES[path];
  if (Tab) {
    return (
      <>
        <Suspense fallback={<Loading />}><Tab /></Suspense>
        <TabBar current={path} />
      </>
    );
  }
  const Screen = ROUTES[path];
  const screenKey = path.startsWith('/food/') ? path + '?' + query.toString() : path;
  if (Screen) return <Suspense key={screenKey} fallback={<Loading />}><Screen /></Suspense>;
  return (
    <Page title="Página no encontrada">
      <Notice text="Esta sección no existe." />
    </Page>
  );
}

export function App() {
  const [state, setState] = useState<'loading' | 'ready' | Error>('loading');

  const [attempt, setAttempt] = useState(0);
  const [partial, setPartial] = useState(false);
  useEffect(() => {
    let active = true;
    resilient(() => initDatabase(db), { timeoutMs: 15000 }).then(
      complete => { if (active) { setPartial(!complete); setState('ready'); } },
      (e: unknown) => { if (active) setState(new Error(describeError(e))); },
    );
    return () => { active = false; };
  }, [attempt]);
  useEffect(() => {
    if (state !== 'ready') return;
    void requestPersistentStorage();
    return watchConnection(db);
  }, [state]);

  useEffect(() => state === 'ready' ? watchKage(db) : undefined, [state]);

  if (state === 'loading') return <Loading message="Preparando tus datos…" />;
  if (state instanceof Error) {
    return (
      <Page>
        <h1 className="text-xl font-bold">No se pudo abrir Kawsay</h1>
        <Notice tone="error" text={state.message} />
        <p className="text-sm text-muted">Cierra otras ventanas de Kawsay y revisa que el navegador permita guardar datos. Evita borrar los datos del sitio.</p>
        <Button label="Reintentar apertura" onClick={() => { setState('loading'); setAttempt(n => n + 1); }} />
        <Button label="Recargar la app" variant="secondary" onClick={() => window.location.reload()} />
      </Page>
    );
  }
  return (
    <ErrorBoundary>
      <OnboardingProvider>
        {partial && <div className="pt-safe mx-auto max-w-xl p-3">
          <Notice tone="warn" text="Parte del catálogo no pudo cargarse. Tus registros siguen disponibles. Revisa el almacenamiento en Ajustes." />
          <Button compact label="Reintentar catálogo" variant="ghost" onClick={() => {
            void initDatabase(db).then(ok => setPartial(!ok)).catch(() => setPartial(true));
          }} />
        </div>}
        <Router />
      </OnboardingProvider>
      <GlobalErrorToast />
    </ErrorBoundary>
  );
}
