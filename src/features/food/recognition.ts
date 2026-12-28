import { DISHES } from '../../data/dishes';
import { dishEstimate, type RankedEstimate } from './estimate';
import { visualParts } from './combinations';

/** La clave solo describe sugerencias. Nunca contiene fotos, nombres personalizados ni porciones. */
export function plateHint(result?: { ranked: RankedEstimate[]; sides: RankedEstimate[] } | null) {
  const top = result?.ranked[0];
  if (!top || !result) return;
  const keys = visualParts(top, result.sides).sort();
  return keys.length ? top.estimate.seedKey + '|' + keys.join(',') : top.estimate.seedKey;
}

export function signalFor(ranked: RankedEstimate[], agreement?: boolean) {
  const [top, next] = ranked;
  if (!top || top.score < .12) return { clear: false, reason: 'Hay poca información visual.' };
  if (top.score - (next?.score ?? 0) < .05) return { clear: false, reason: 'Varias opciones tienen una puntuación similar.' };
  if (agreement === false) return { clear: false, reason: 'Las vistas de la foto no confirman el mismo plato.' };
  if (next && next.score >= .12 && top.estimate.category.key !== next.estimate.category.key) {
    return { clear: false, reason: 'Hay señales de distintos tipos de comida.' };
  }
  if (top.estimate.kind !== 'dish') return { clear: false, reason: 'Solo se pudo estimar el tipo de comida.' };
  return { clear: true, reason: '' };
}

// Preguntas para el usuario. No son ingredientes detectados ni aumentan la puntuación.
const guides = {
  sopa: [
    ['encebollado', 'Pescado y yuca'], ['locro_papa', 'Papa y queso'], ['caldo_gallina', 'Caldo con pollo'],
    ['viche', 'Pescado y maní'], ['sopa_quinua', 'Quinua'],
  ],
  arroz: [
    ['arroz_pollo', 'Arroz y pollo'], ['arroz_marinero', 'Arroz y mariscos'], ['chaulafan', 'Arroz frito'],
    ['arroz_menestra', 'Arroz y menestra'], ['arroz_huevo', 'Arroz y huevo'],
  ],
  empanada: [
    ['empanada_viento', 'Masa frita con queso'], ['empanada_verde', 'Masa de verde'],
    ['empanada_horno', 'Masa horneada'],
  ],
  bocados: [
    ['bolon', 'Verde y queso'], ['bolon_mixto', 'Verde y chicharrón'], ['muchin', 'Masa de yuca'], ['corviche', 'Verde y pescado'],
  ],
  verde: [
    ['bolon', 'Bolón de queso'], ['bolon_mixto', 'Bolón mixto'], ['tigrillo', 'Verde revuelto con huevo'], ['patacones', 'Rodajas fritas'],
  ],
} as const;

export function guidedOptions(ranked: RankedEstimate[], clear: boolean) {
  const main = ranked[0];
  if (!main || main.score < .08) return [];
  const key = main.estimate.seedKey;
  const category = main.estimate.category.key;
  if (clear && ['dish:sushi', 'dish:onigiri', 'dish:poke'].includes(key)) return [];
  const rivals = ranked.slice(0, 5).filter(r => r.score >= .045);
  const group =
    (category === 'sopa' || category === 'sopa_crema') ? 'sopa' :
    (key.startsWith('dish:empanada_') || (!clear && rivals.some(r => r.estimate.seedKey.startsWith('dish:empanada_')))) ? 'empanada' :
    (['dish:croquetas', 'dish:falafel'].includes(key) && (!clear || main.score < .35)) ? 'bocados' :
    (category === 'arroz' || (!clear && rivals.filter(r => r.estimate.category.key === 'arroz').length >= 2)) ? 'arroz' :
    ['dish:patacones', 'dish:verde_asado', 'dish:bolon', 'dish:tigrillo'].includes(key) ? 'verde' : null;
  if (!group) return [];
  return guides[group].flatMap(([id, clue]) => {
    const dish = DISHES.find(d => d.key === id);
    return dish && 'dish:' + id !== key ? [{ clue, estimate: dishEstimate(dish) }] : [];
  });
}
