import { useLiveQuery } from 'dexie-react-hooks';
import { useEffect, useState, type ComponentType } from 'react';

import { ErrorBoundary, GlobalErrorToast } from './components/ErrorBoundary';
import { TabBar } from './components/TabBar';
import { Loading, Notice, Page } from './components/ui';
import { db } from './db/db';
import { getProfile } from './db/repositories';
import { watchConnection } from './db/resilience';
import { initDatabase } from './db/seed';
import { OnboardingProvider } from './features/onboarding/OnboardingContext';
import { requestPersistentStorage } from './lib/platform';
import { BodyManual, BodyPhoto } from './pages/bodyPages';
import { Body } from './pages/Body';
import { Dashboard } from './pages/Dashboard';
import { FoodBarcode, FoodCreate, FoodPhoto, FoodPortion, FoodQuick, FoodSearch } from './pages/food';
import { Activity, Basics, BodyFat, GoalStep, Welcome } from './pages/onboarding';
import { Settings } from './pages/Settings';
import { navigate, useRoute } from './router';

const TAB_ROUTES: Record<string, ComponentType> = {
  '/': Dashboard,
  '/body': Body,
  '/settings': Settings,
};

const ROUTES: Record<string, ComponentType> = {
  '/food/search': FoodSearch,
  '/food/portion': FoodPortion,
  '/food/barcode': FoodBarcode,
  '/food/photo': FoodPhoto,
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
  const { path } = useRoute();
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
    return <Step />;
  }
  const Tab = TAB_ROUTES[path];
  if (Tab) {
    return (
      <>
        <Tab />
        <TabBar current={path} />
      </>
    );
  }
  const Screen = ROUTES[path];
  if (Screen) return <Screen />;
  return (
    <Page title="Página no encontrada">
      <Notice text="Esta sección no existe." />
    </Page>
  );
}

export function App() {
  const [state, setState] = useState<'loading' | 'ready' | Error>('loading');

  useEffect(() => {
    initDatabase(db).then(
      () => setState('ready'),
      (e: unknown) => setState(e instanceof Error ? e : new Error(String(e))),
    );
    void requestPersistentStorage();
    return watchConnection(db);
  }, []);

  if (state === 'loading') return <Loading message="Preparando tus datos…" />;
  if (state instanceof Error) {
    return (
      <Page>
        <Notice
          tone="error"
          text={`No se pudo abrir la base de datos local (${state.message}). En Safari, desactiva la navegación privada: IndexedDB no está disponible en ese modo.`}
        />
      </Page>
    );
  }
  return (
    <ErrorBoundary>
      <OnboardingProvider>
        <Router />
      </OnboardingProvider>
      <GlobalErrorToast />
    </ErrorBoundary>
  );
}
