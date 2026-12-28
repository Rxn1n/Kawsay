import { localSuggestions, type RankedEstimate } from './estimate';

export type FocusArea = { x: number; y: number; size: number };

/** Coordenadas relativas al tamaño natural, incluido el caso de fotos verticales. */
export function focusRect(width: number, height: number, area: FocusArea) {
  if (![width, height, area.x, area.y, area.size].every(Number.isFinite) || width < 1 || height < 1) {
    throw new Error('No se pudo leer el área de la foto.');
  }
  const side = Math.max(1, Math.round(Math.min(width, height) * Math.min(1, Math.max(0.2, area.size))));
  const origin = (axis: number, fraction: number) =>
    Math.min(axis - side, Math.max(0, Math.round(axis * fraction - side / 2)));
  return { left: origin(width, area.x), top: origin(height, area.y), side };
}

// Son opciones de búsqueda para descomponer platos, nunca detecciones ni cantidades inferidas.
const PARTS: Record<string, string[]> = {
  arroz: ['arroz_blanco_cocido', 'pollo_pechuga_cocida', 'huevo_entero', 'lentejas_cocidas'],
  pollo: ['pollo_pechuga_cocida', 'arroz_blanco_cocido', 'papa_cocida', 'dish:ensalada_verde'],
  carne: ['dish:carne_asada', 'arroz_blanco_cocido', 'dish:huevo_frito', 'dish:papas_fritas'],
  pescado: ['dish:pescado_plancha', 'dish:camaron_cocido', 'arroz_blanco_cocido', 'dish:patacones'],
  ensalada: ['aguacate', 'brocoli_cocido', 'huevo_entero', 'atun_agua', 'aceite_oliva'],
  legumbres: ['lentejas_cocidas', 'frijoles_negros_cocidos', 'arroz_blanco_cocido'],
  desayuno: ['avena_hojuelas', 'leche_entera', 'platano_banana', 'huevo_entero', 'pan_integral'],
  huevos: ['huevo_entero', 'clara_huevo', 'dish:huevo_frito', 'pan_integral'],
  pan: ['pan_integral', 'huevo_entero', 'aguacate'],
  fruta: ['platano_banana', 'manzana', 'yogur_griego_descremado'],
};

export function plateChoices(ranked: RankedEstimate[], sides: RankedEstimate[] = []) {
  const primary = ranked[0]?.estimate;
  const suggested = [...ranked.slice(0, 2), ...sides, ...ranked.slice(2, 4)]
    .filter(r => r.estimate.kind === 'dish').map(r => r.estimate.seedKey);
  const regional = localSuggestions(ranked, 2).map(e => e.seedKey);
  const possible = primary ? PARTS[primary.category.key] ?? [] : [];
  return {
    matches: [...new Set(suggested)],
    alternatives: [...new Set([...regional, ...possible])].filter(key => !suggested.includes(key)),
  };
}
