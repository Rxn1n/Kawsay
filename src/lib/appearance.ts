export const palettes = { bosque: 'Bosque', paramo: 'Páramo', inti: 'Inti' };
export type Appearance = {
  palette: keyof typeof palettes;
  compact: boolean;
  still: boolean;
};

const key = 'kawsay.appearance.v1';

export function parseAppearance(raw: string | null): Appearance {
  let data;
  try { data = JSON.parse(raw || '{}'); } catch { data = null; }
  const palette = data?.palette;
  return {
    palette: palette === 'paramo' || palette === 'inti' ? palette : 'bosque',
    compact: data?.compact === true,
    still: data?.still === true,
  };
}

let value = parseAppearance(null);
const listeners = new Set<() => void>();
export function subscribeAppearance(fn: () => void) {
  listeners.add(fn);
  return () => { listeners.delete(fn); };
}
export const getAppearance = () => value;

function apply(next: Appearance) {
  value = next;
  const root = document.documentElement;
  root.dataset.palette = next.palette;
  root.toggleAttribute('data-compact', next.compact);
  root.toggleAttribute('data-still', next.still);
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', getComputedStyle(root).getPropertyValue('--color-bg').trim());
  listeners.forEach(listener => listener());
}

export function initializeAppearance() {
  try { apply(parseAppearance(localStorage.getItem(key))); } catch { apply(value); }
  window.addEventListener('storage', event => {
    if (event.key === key || event.key === null) apply(parseAppearance(event.newValue));
  });
}

export function resetAppearance() {
  apply(parseAppearance(null));
  try { localStorage.removeItem(key); } catch { /* Almacenamiento deshabilitado. */ }
}

export function saveAppearance(next: Appearance) {
  apply(next);
  try { localStorage.setItem(key, JSON.stringify(next)); return true; }
  catch { return false; }
}
