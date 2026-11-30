/**
 * Post-proceso del clasificador de comida (MediaPipe ImageClassifier):
 * filtra categorías y traduce las etiquetas al español para buscar en el
 * catálogo local.
 */

export interface FoodPrediction {
  index: number;
  label: string;
  /** Confianza 0–1. */
  score: number;
}

/** Descarta fondo ("__background__"), etiquetas vacías y puntuaciones bajas. */
export function cleanPredictions(
  categories: readonly { index: number; categoryName: string; displayName?: string; score: number }[],
  k = 3,
  minScore = 0.03,
): FoodPrediction[] {
  return categories
    .map((c) => ({ index: c.index, label: (c.displayName || c.categoryName || '').trim(), score: c.score }))
    .filter((c) => c.label && !c.label.startsWith('__') && c.score >= minScore)
    .sort((a, b) => b.score - a.score)
    .slice(0, k);
}

// ───────────────────── Traducción inglés → español ─────────────────────

/** Frases (más largas primero) y palabras frecuentes en etiquetas de comida. */
const PHRASES: Record<string, string> = {
  'sweet potato': 'camote',
  'black beans': 'frijoles negros',
  'black bean': 'frijoles negros',
  'egg white': 'clara',
  'chicken breast': 'pechuga pollo',
  'ground beef': 'carne molida',
  'olive oil': 'aceite oliva',
  'greek yogurt': 'yogur griego',
  'whole wheat bread': 'pan integral',
  'brown rice': 'arroz',
  'white rice': 'arroz blanco',
  'steamed rice': 'arroz',
  'fried rice': 'arroz',
  'boiled egg': 'huevo',
  'fried egg': 'huevo',
  'scrambled eggs': 'huevo',
  'mashed potatoes': 'papa',
  'french fries': 'papa',
  'baked potato': 'papa',
  'grilled chicken': 'pollo',
  'granny smith': 'manzana',
  'french loaf': 'pan',
  'mashed potato': 'papa',
  'head cabbage': 'col',
  'roast chicken': 'pollo',
  'fried chicken': 'pollo',
};

const WORDS: Record<string, string> = {
  chicken: 'pollo', breast: 'pechuga', rice: 'arroz', egg: 'huevo', eggs: 'huevo', omelette: 'huevo',
  omelet: 'huevo', oat: 'avena', oats: 'avena', oatmeal: 'avena', porridge: 'avena', banana: 'banana',
  apple: 'manzana', potato: 'papa', potatoes: 'papa', tuna: 'atun', salmon: 'salmon', beef: 'carne',
  steak: 'carne', hamburger: 'carne', burger: 'carne', lentil: 'lentejas', lentils: 'lentejas',
  bean: 'frijoles', beans: 'frijoles', milk: 'leche', yogurt: 'yogur', yoghurt: 'yogur', bread: 'pan',
  toast: 'pan', broccoli: 'brocoli', avocado: 'aguacate', guacamole: 'aguacate', oil: 'aceite',
  salad: 'ensalada', pasta: 'pasta', spaghetti: 'pasta', pork: 'cerdo', fish: 'pescado', shrimp: 'camaron',
  cheese: 'queso', orange: 'naranja', strawberry: 'fresa', strawberries: 'fresa', mango: 'mango',
  pineapple: 'pina', grape: 'uva', grapes: 'uva', tomato: 'tomate', carrot: 'zanahoria', corn: 'maiz',
  soup: 'sopa', plantain: 'platano', quinoa: 'quinua', turkey: 'pavo', ham: 'jamon', nuts: 'nueces',
  almond: 'almendras', almonds: 'almendras', peanut: 'mani', papaya: 'papaya', watermelon: 'sandia',
  melon: 'melon', pear: 'pera', lettuce: 'lechuga', spinach: 'espinaca', cucumber: 'pepino',
};

const STOPWORDS = new Set(['and', 'with', 'of', 'the', 'a', 'in', 'style', 'dish']);

export interface TranslatedLabel {
  /** Texto para buscar en el catálogo local (palabras traducidas). */
  query: string;
  /** Términos traducidos individuales, para búsquedas de respaldo. */
  terms: string[];
  translated: boolean;
}

export function translateFoodLabel(label: string): TranslatedLabel {
  let text = label.toLowerCase().replace(/\(.*?\)/g, ' ').replace(/[^a-z\s-]/g, ' ').replace(/-/g, ' ');
  const terms: string[] = [];
  const phrases = Object.keys(PHRASES).sort((a, b) => b.length - a.length);
  for (const phrase of phrases) {
    const re = new RegExp(`\\b${phrase}\\b`, 'g');
    if (re.test(text)) {
      terms.push(PHRASES[phrase]!);
      text = text.replace(re, ' ');
    }
  }
  for (const word of text.split(/\s+/).filter(Boolean)) {
    if (STOPWORDS.has(word)) continue;
    const t = WORDS[word];
    if (t) terms.push(t);
  }
  const unique = [...new Set(terms)];
  if (unique.length === 0) {
    const fallback = label.toLowerCase().trim();
    return { query: fallback, terms: [fallback], translated: false };
  }
  return { query: unique.join(' '), terms: unique, translated: true };
}
