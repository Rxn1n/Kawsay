import { OFF_BASE_URL, OFF_USER_AGENT } from '../config';
import type { NewFood } from '../db/repositories/foodRepo';

/**
 * Cliente mínimo de Open Food Facts (API pública, sin clave).
 * Solo lectura de productos por código de barras.
 */

export class OffError extends Error {
  constructor(
    public readonly code: 'INVALID_BARCODE' | 'NOT_FOUND' | 'NO_NUTRITION' | 'NETWORK' | 'RATE_LIMIT',
    message: string,
  ) {
    super(message);
    this.name = 'OffError';
  }
}

/** Valida un GTIN (EAN-8, UPC-A, EAN-13, GTIN-14) con su dígito de control. */
export function isValidGtin(code: string): boolean {
  if (!/^\d{8}$|^\d{12,14}$/.test(code)) return false;
  const digits = code.split('').map(Number);
  const check = digits.pop()!;
  let sum = 0;
  // Desde la derecha: pesos 3,1,3,1…
  for (let i = digits.length - 1, w = 3; i >= 0; i--, w = w === 3 ? 1 : 3) sum += digits[i]! * w;
  return (10 - (sum % 10)) % 10 === check;
}

/** Normaliza: quita espacios y convierte UPC-E escaneado como 12 dígitos tal cual. */
export function normalizeBarcode(raw: string): string {
  return raw.replace(/\D/g, '');
}

const num = (v: unknown): number | null => {
  const n = typeof v === 'string' ? Number(v.replace(',', '.')) : typeof v === 'number' ? v : NaN;
  return Number.isFinite(n) && n >= 0 ? n : null;
};

const round1 = (n: number): number => Math.round(n * 10) / 10;

/**
 * Convierte la respuesta de `/api/v2/product/{code}.json` en un alimento del
 * catálogo. Lanza `OffError` si el producto no existe o no tiene datos
 * nutricionales por 100 g.
 */
export function parseOffProduct(json: unknown, barcode: string): NewFood {
  const root = (json ?? {}) as { status?: number; product?: Record<string, unknown> };
  const p = root.product;
  if (root.status !== 1 || !p) {
    throw new OffError('NOT_FOUND', 'Este producto no está en Open Food Facts.');
  }
  const n = (p.nutriments ?? {}) as Record<string, unknown>;
  let kcal = num(n['energy-kcal_100g']);
  if (kcal === null) {
    const kj = num(n['energy-kj_100g']) ?? num(n['energy_100g']);
    if (kj !== null) kcal = kj / 4.184;
  }
  const protein = num(n['proteins_100g']);
  const carbs = num(n['carbohydrates_100g']);
  const fat = num(n['fat_100g']);
  if (kcal === null || protein === null || carbs === null || fat === null) {
    throw new OffError(
      'NO_NUTRITION',
      'El producto existe en Open Food Facts pero le faltan calorías o macros por 100 g.',
    );
  }

  const str = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v.trim() : null);
  const name =
    str(p.product_name_es) ?? str(p.product_name) ?? str(p.generic_name_es) ?? str(p.generic_name) ?? `Producto ${barcode}`;
  const brand = str(p.brands)?.split(',')[0]?.trim() ?? null;

  const portions: { label: string; grams: number }[] = [];
  const servingG = num(p.serving_quantity);
  if (servingG && servingG > 0 && servingG <= 2000) {
    const servingLabel = str(p.serving_size);
    portions.push({ label: servingLabel ? `1 porción (${servingLabel})` : '1 porción', grams: round1(servingG) });
  }
  portions.push({ label: '100 g', grams: 100 });

  return {
    name,
    brand,
    barcode,
    source: 'open_food_facts',
    category: 'producto',
    kcal100g: round1(Math.min(kcal, 900)),
    protein100g: round1(Math.min(protein, 100)),
    carbs100g: round1(Math.min(carbs, 100)),
    fat100g: round1(Math.min(fat, 100)),
    fiber100g: num(n['fiber_100g']),
    defaultServingG: portions[0]!.grams,
    portions,
  };
}

// ───────────────────────── Limitador de peticiones ─────────────────────────

/** OFF permite ~15 lecturas de producto por minuto por usuario; dejamos margen. */
const MAX_REQUESTS_PER_MINUTE = 10;
const recent: number[] = [];

export function canRequestNow(now = Date.now()): boolean {
  while (recent.length && now - recent[0]! > 60_000) recent.shift();
  return recent.length < MAX_REQUESTS_PER_MINUTE;
}

const FIELDS = [
  'code', 'product_name', 'product_name_es', 'generic_name', 'generic_name_es', 'brands',
  'nutriments', 'serving_size', 'serving_quantity',
].join(',');

/** Descarga un producto de Open Food Facts. Requiere conexión. */
export async function fetchOffProduct(barcode: string, timeoutMs = 10_000): Promise<NewFood> {
  const code = normalizeBarcode(barcode);
  if (!isValidGtin(code)) throw new OffError('INVALID_BARCODE', 'El código de barras no es válido.');
  if (!canRequestNow()) {
    throw new OffError('RATE_LIMIT', 'Demasiadas consultas seguidas. Espera un minuto e inténtalo de nuevo.');
  }
  recent.push(Date.now());

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  let response: Response;
  try {
    // En el navegador "User-Agent" es una cabecera controlada por el propio navegador:
    // no se envía (evita además una petición CORS de verificación). En Node/pruebas sí.
    const inBrowser = typeof window !== 'undefined';
    response = await fetch(`${OFF_BASE_URL}/api/v2/product/${code}.json?fields=${FIELDS}`, {
      headers: inBrowser ? { Accept: 'application/json' } : { 'User-Agent': OFF_USER_AGENT, Accept: 'application/json' },
      signal: controller.signal,
    });
  } catch {
    throw new OffError('NETWORK', 'Sin conexión con Open Food Facts. Puedes crear el alimento manualmente.');
  } finally {
    clearTimeout(timer);
  }
  if (response.status === 404) throw new OffError('NOT_FOUND', 'Este producto no está en Open Food Facts.');
  if (response.status === 429 || response.status === 503) {
    throw new OffError('RATE_LIMIT', 'Open Food Facts está saturado. Inténtalo en unos minutos.');
  }
  if (!response.ok) throw new OffError('NETWORK', `Open Food Facts respondió con error ${response.status}.`);
  return parseOffProduct(await response.json(), code);
}
