import { ingredientKeys, ingredients, type Ingredient } from '../../data/combos';
import { canonicalWord, normalizeSearchText } from '../../lib/foodNames';

const names = new Map<string, Ingredient>();
const normalize = (text: string) => normalizeSearchText(text).split(' ').map(canonicalWord).join(' ');
for (const key of ingredientKeys) names.set(normalize(ingredients[key][0]), key);

const phrases: Partial<Record<Ingredient, string[]>> = {
  arroz: ['arroz blanco', 'arroz cocido', 'arroz blanco cocido'],
  pollo: ['pechuga de pollo', 'pechuga de pollo cocida'],
  carne: ['carne asada', 'bistec'], pescado: ['pescado a la plancha'],
  camaron: ['camaron cocido'], camaron_apanado: ['camaron apanado'],
  atun: ['atun en agua'], lenteja: ['menestra de lentejas', 'lentejas cocidas'],
  frejol: ['menestra de frejol', 'frejol negro'], verde: ['platano verde asado'],
  ensalada: ['ensalada', 'ensalada verde con aderezo'], pollo_asado: ['pollo a la brasa'],
  papa: ['papa', 'papas cocidas'], camote: ['camote cocido'], brocoli: ['brocoli cocido'],
  bolon: ['bolon de verde con queso'], huevo_duro: ['huevo cocido'],
};
for (const key of ingredientKeys) {
  for (const phrase of phrases[key] ?? []) names.set(normalize(phrase), key);
}

/** Solo propone un borrador si se entienden todos los componentes. */
export function typedPlate(query: string): Ingredient[] {
  if (query.length > 200 || /[0-9/]/.test(query)) return [];
  const text = normalize(query);
  if (!text || names.has(text)) return [];
  const tokens = text.split(' ');
  const parts = new Set<Ingredient>();
  let start = 0;
  while (start < tokens.length) {
    let end = Math.min(start + 6, tokens.length);
    let found: Ingredient | undefined;
    while (end > start) {
      found = names.get(tokens.slice(start, end).join(' '));
      if (found) break;
      end--;
    }
    if (!found || parts.has(found)) return [];
    parts.add(found);
    if (end === tokens.length) break;
    start = end;
    if (['y', 'con'].includes(tokens[start]!)) start++;
    if (start === tokens.length) return [];
  }
  return parts.size >= 2 && parts.size <= 8 ? [...parts] : [];
}
