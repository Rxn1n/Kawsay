import type { DishCategoryKey } from '../../data/dishCategories';

// Solo en memoria y asociada a su entrada, nunca al historial de texto del navegador.
type SearchView = { text: string; category: DishCategoryKey | null; y: number };
export const views = new Map<string, SearchView>();
export function clearSearchViews() { views.clear(); }
