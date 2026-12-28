import { useMemo, useSyncExternalStore } from 'react';

/**
 * Router mínimo basado en el hash (#/ruta?param=valor). Funciona en GitHub
 * Pages sin redirecciones 404 y dentro de la PWA instalada.
 */

export interface Route {
  path: string;
  query: URLSearchParams;
}

export function parseHash(hash: string): Route {
  const raw = hash.replace(/^#/, '') || '/';
  const index = raw.indexOf('?');
  const path = index < 0 ? raw : raw.slice(0, index);
  const qs = index < 0 ? '' : raw.slice(index + 1);
  return { path: path || '/', query: new URLSearchParams(qs) };
}

const subscribe = (cb: () => void) => {
  window.addEventListener('hashchange', cb);
  return () => window.removeEventListener('hashchange', cb);
};
const getHash = () => window.location.hash;

export function useRoute(): Route {
  const hash = useSyncExternalStore(subscribe, getHash, () => '');
  return useMemo(() => parseHash(hash), [hash]);
}

/** Un enlace directo también puede conservar su búsqueda al abrir una porción. */
export function claimEntry() {
  if (!entryKey()) {
    const state = { ...window.history.state, kwEntry: newEntryId(), kwBack: false };
    window.history.replaceState(state, '', window.location.href);
  }
}
const newEntryId = () => crypto.randomUUID?.() ?? String(performance.now());

/** Construye "/ruta?a=1&b=2" omitiendo valores vacíos. */
export function to(path: string, params?: Record<string, string | number | null | undefined>): string {
  const qs = new URLSearchParams();
  for (const [k, v] of Object.entries(params ?? {})) if (v !== null && v !== undefined && v !== '') qs.set(k, String(v));
  const s = qs.toString();
  return s ? `${path}?${s}` : path;
}

/** Solo se usa Atrás cuando la entrada fue creada dentro de Kawsay. */
export function entryKey(): string | undefined {
  const state = window.history.state;
  return typeof state?.kwEntry === 'string' ? state.kwEntry : undefined;
}

export function navigate(path: string, opts: { replace?: boolean } = {}): void {
  const history = window.history;
  const same = window.location.hash === '#' + path;
  if (!same) {
    const state = {
      kwEntry: newEntryId(),
      kwBack: opts.replace ? history.state?.kwBack === true : true,
    };
    if (opts.replace) history.replaceState(state, '', '#' + path);
    else history.pushState(state, '', '#' + path);
    window.dispatchEvent(new HashChangeEvent('hashchange'));
  }
  window.scrollTo(0, 0);
}

export function goBack(fallback = '/'): void {
  if (entryKey() && window.history.state.kwBack === true && window.history.length > 1) window.history.back();
  else navigate(fallback, { replace: true });
}
