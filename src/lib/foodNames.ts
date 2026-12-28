/** Usa el mismo vocabulario para buscar y para separar un plato escrito. */
export function normalizeSearchText(text: string): string {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/[^a-z0-9 ]+/g, ' ').replace(/\s+/g, ' ').trim();
}

const groups = [
  'banana guineo banano bananas guineos bananos', 'aguacate palta aguacates paltas',
  'papa papas patata patatas', 'camote batata boniato', 'frijol frijoles frejol frejoles poroto porotos habichuelas',
  'camaron camarones', 'patacon patacones toston tostones', 'lenteja lentejas',
  'sanduche sandwich sanduiche emparedado sandwiches sanduches', 'ceviche cebiche seviche sebiche',
  'yogur yogurt yoghurt', 'fresa frutilla fresas frutillas', 'choclo choclos mazorca mazorcas',
  'quinua quinoa', 'chocho chochos tarwi', 'llapingacho llapingachos yapingacho yapingachos',
  'bolon bolones', 'empanada empanadas', 'humita humitas huminta humintas', 'tamal tamales',
  'huevo huevos', 'frita fritas', 'frito fritos', 'apanado apanados empanado empanados empanizado empanizados',
  'cerdo chancho puerco', 'mani cacahuete cacahuate', 'jugo zumo', 'bistec bistek bife',
  'broaster broster', 'asado rostizado', 'chaulafan chaufa', 'quimbolito quimbolitos',
  'cevichocho cevichochos cebichocho cebichochos', 'pina anana', 'maracuya parchita',
];
const words = new Map<string, string>();
for (const group of groups) {
  const [first, ...aliases] = group.split(' ');
  for (const alias of aliases) words.set(alias, first!);
}
export const canonicalWord = (word: string) => words.get(word) ?? word;

const connectors = new Set(['de', 'del', 'con', 'la', 'al', 'y', 'a', 'el', 'las', 'los']);
export function foodWords(normalized: string) {
  return normalized.split(' ').filter(w => w && !connectors.has(w)).map(canonicalWord);
}
