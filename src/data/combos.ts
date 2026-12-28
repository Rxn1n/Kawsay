import seed from './seed_foods.json';
import type { DishData } from './dishes';

export const ingredients = {
  arroz: ['Arroz', 'arroz_blanco_cocido', 150],
  pollo: ['Pollo', 'pollo_pechuga_cocida', 100],
  carne: ['Carne', 'dish:carne_asada', 100],
  pescado: ['Pescado', 'dish:pescado_plancha', 120],
  camaron: ['Camarón', 'dish:camaron_cocido', 100],
  atun: ['Atún', 'atun_agua', 80],
  huevo_duro: ['Huevo duro', 'huevo_entero', 50],
  huevo: ['Huevo frito', 'dish:huevo_frito', 46],
  lenteja: ['Lentejas', 'lentejas_cocidas', 100],
  frejol: ['Fréjol', 'frijoles_negros_cocidos', 100],
  verde: ['Verde asado', 'dish:verde_asado', 100],
  patacon: ['Patacones', 'dish:patacones', 90],
  ensalada: ['Ensalada verde', 'dish:ensalada_verde', 80],
  aguacate: ['Aguacate', 'aguacate', 50],
  papa: ['Papa cocida', 'papa_cocida', 140],
  pan: ['Pan integral', 'pan_integral', 60],
  pollo_asado: ['Pollo asado', 'dish:pollo_asado', 150],
  pollo_frito: ['Pollo frito', 'dish:pollo_frito', 110],
  pescado_frito: ['Pescado frito', 'dish:pescado_frito', 180],
  camaron_apanado: ['Camarón apanado', 'dish:camarones_apanados', 180],
  camaron_ajillo: ['Camarón al ajillo', 'dish:camarones', 150],
  bolon: ['Bolón de queso', 'dish:bolon', 200],
  tigrillo: ['Tigrillo', 'dish:tigrillo', 200],
  cafe: ['Café con leche', 'dish:cafe_leche', 250],
  cerdo: ['Cerdo asado', 'dish:cerdo_asado', 150],
  mote: ['Mote pillo', 'dish:mote_pillo', 100],
  llapingacho: ['Llapingachos', 'dish:llapingachos', 200],
  choclo: ['Choclo con queso', 'dish:choclo_queso', 220],
  camote: ['Camote', 'camote_cocido', 140],
  brocoli: ['Brócoli', 'brocoli_cocido', 80],
  avena: ['Avena en hojuelas', 'avena_hojuelas', 40],
  guineo: ['Guineo', 'platano_banana', 100],
  yogur: ['Yogur griego', 'yogur_griego_descremado', 150],
  papas_fritas: ['Papas fritas', 'dish:papas_fritas', 120],
} as const;

export type Ingredient = keyof typeof ingredients;
export const ingredientKeys = Object.keys(ingredients) as Ingredient[];

// Son ejemplos editables. El peso de cada componente es el del alimento preparado.
type Combo = [string, string, DishData['cat'], Ingredient[], string];
export const combos: Combo[] = [
  ['menestra_pollo', 'Arroz con lentejas y pollo', 'legumbres', ['arroz', 'lenteja', 'pollo'], 'menestra de lenteja pollo pechuga'],
  ['menestra_frejol', 'Arroz con fréjol y carne asada', 'legumbres', ['arroz', 'frejol', 'carne'], 'menestra frijol negro res bistec'],
  ['arroz_atun', 'Arroz con atún y aguacate', 'arroz', ['arroz', 'atun', 'aguacate'], 'palta'],
  ['arroz_camaron', 'Arroz con camarón y patacones', 'arroz', ['arroz', 'camaron', 'patacon'], 'camarones verde tostones'],
  ['arroz_pescado', 'Arroz con pescado y ensalada', 'pescado', ['arroz', 'pescado', 'ensalada'], 'filete plancha'],
  ['arroz_carne_huevo', 'Arroz con carne y huevo frito', 'carne', ['arroz', 'carne', 'huevo'], 'bistec a caballo res'],
  ['pollo_patacones', 'Pollo con patacones y ensalada', 'pollo', ['pollo', 'patacon', 'ensalada'], 'verde tostones'],
  ['verde_huevo', 'Verde asado con huevo frito', 'desayuno', ['verde', 'huevo'], 'platano verde'],
  ['papa_atun', 'Papa con atún y aguacate', 'tuberculo', ['papa', 'atun', 'aguacate'], 'papas cocidas palta'],
  ['pan_aguacate', 'Pan integral con aguacate y huevo', 'desayuno', ['pan', 'aguacate', 'huevo'], 'tostada palta'],
  ['ensalada_camaron', 'Ensalada verde con camarón y aguacate', 'ensalada', ['ensalada', 'camaron', 'aguacate'], 'camarones palta'],
  ['arroz_lenteja_huevo', 'Arroz con lentejas y huevo frito', 'legumbres', ['arroz', 'lenteja', 'huevo'], 'menestra de lenteja'],
  ['bolon_huevo', 'Bolón de queso con huevo frito', 'desayuno', ['bolon', 'huevo'], 'verde desayuno costeño'],
  ['tigrillo_cafe', 'Tigrillo con café con leche', 'desayuno', ['tigrillo', 'cafe'], 'verde desayuno'],
  ['mote_cerdo', 'Cerdo asado con mote pillo y aguacate', 'cerdo', ['cerdo', 'mote', 'aguacate'], 'chancho cerdo palta'],
  ['llapingacho_huevo', 'Llapingachos con huevo frito y aguacate', 'tuberculo', ['llapingacho', 'huevo', 'aguacate'], 'tortilla papa queso palta'],
  ['choclo_aguacate', 'Choclo con queso y aguacate', 'verdura', ['choclo', 'aguacate'], 'maiz palta'],
  ['arroz_frito_pescado', 'Arroz con pescado frito y patacones', 'pescado', ['arroz', 'pescado_frito', 'patacon'], 'filete tostones'],
  ['menestra_pollo_asado', 'Arroz con fréjol y pollo asado', 'legumbres', ['arroz', 'frejol', 'pollo_asado'], 'menestra pollo brasa'],
  ['pollo_papas', 'Pollo asado con papas fritas y ensalada', 'pollo', ['pollo_asado', 'papas_fritas', 'ensalada'], 'brasa rostizado'],
  ['arroz_apanado', 'Arroz con camarón apanado y ensalada', 'pescado', ['arroz', 'camaron_apanado', 'ensalada'], 'camarones empanizado'],
  ['camote_pescado', 'Pescado a la plancha con camote y brócoli', 'pescado', ['pescado', 'camote', 'brocoli'], 'batata filete'],
  ['pan_atun', 'Pan integral con atún y aguacate', 'sanduche', ['pan', 'atun', 'aguacate'], 'sanduche palta'],
  ['avena_guineo', 'Avena en hojuelas con guineo y yogur griego', 'desayuno', ['avena', 'guineo', 'yogur'], 'banana banano yogurt'],
];

export function buildCombos(base: readonly DishData[]): DishData[] {
  return combos.map(([key, name, cat, parts, es]) => {
    const sums = [0, 0, 0, 0, 0];
    let grams = 0;
    for (const part of parts) {
      const [, id, amount] = ingredients[part];
      const f = seed.foods.find(item => item.seed_key === id);
      const n = f ? [f.kcal_100g, f.protein_100g, f.carbs_100g, f.fat_100g, f.fiber_100g]
        : base.find(d => 'dish:' + d.key === id)?.n;
      if (!n) throw new Error('Falta el ingrediente ' + id);
      n.forEach((value, i) => { sums[i] = sums[i]! + value * amount; });
      grams += amount;
    }
    const per100 = (i: number) => Math.round(sums[i]! / grams * 10) / 10;
    return { key, name, cat, es, local: true, n: [per100(0), per100(1), per100(2), per100(3), per100(4)],
      portions: [['1 plato de ejemplo', grams], ['½ plato', grams / 2]] };
  });
}
