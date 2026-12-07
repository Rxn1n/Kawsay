/**
 * Tipos de plato con valores promedio por 100 g y porción típica. Se usan
 * cuando el clasificador reconoce una comida que no está en la base de
 * platos: siempre hay una estimación razonable que el usuario puede ajustar.
 */

export type DishCategoryKey =
  | 'sopa'
  | 'sopa_crema'
  | 'guiso'
  | 'curry'
  | 'legumbres'
  | 'arroz'
  | 'pasta'
  | 'carne'
  | 'cerdo'
  | 'pollo'
  | 'pescado'
  | 'embutido'
  | 'huevos'
  | 'sanduche'
  | 'antojito'
  | 'pizza'
  | 'bocadito'
  | 'fritura'
  | 'tuberculo'
  | 'pure'
  | 'pan'
  | 'desayuno'
  | 'ensalada'
  | 'verdura'
  | 'fruta'
  | 'queso'
  | 'pastel'
  | 'postre_cremoso'
  | 'postre_frito'
  | 'galleta'
  | 'helado'
  | 'bebida'
  | 'plato';

export interface DishCategory {
  key: DishCategoryKey;
  label: string;
  emoji: string;
  /** [kcal, proteína, carbohidratos, grasa, fibra] por 100 g. */
  n: readonly [number, number, number, number, number];
  servingG: number;
  servingLabel: string;
}

export const DISH_CATEGORIES: Record<DishCategoryKey, DishCategory> = {
  sopa: { key: 'sopa', label: 'Sopa o caldo', emoji: '🍲', n: [60, 3.5, 6.5, 2.2, 0.8], servingG: 400, servingLabel: '1 plato hondo' },
  sopa_crema: { key: 'sopa_crema', label: 'Crema o sopa espesa', emoji: '🥣', n: [95, 3.5, 7, 6, 0.7], servingG: 300, servingLabel: '1 plato' },
  guiso: { key: 'guiso', label: 'Guiso o seco', emoji: '🍛', n: [130, 10, 7, 7, 1.5], servingG: 300, servingLabel: '1 porción' },
  curry: { key: 'curry', label: 'Curry', emoji: '🍛', n: [140, 9, 8, 8.5, 1.5], servingG: 300, servingLabel: '1 porción' },
  legumbres: { key: 'legumbres', label: 'Menestra o legumbres', emoji: '🫘', n: [130, 7.5, 18, 3, 5], servingG: 250, servingLabel: '1 plato' },
  arroz: { key: 'arroz', label: 'Arroz preparado', emoji: '🍚', n: [165, 6.5, 24, 5, 1], servingG: 350, servingLabel: '1 plato' },
  pasta: { key: 'pasta', label: 'Pasta o tallarines', emoji: '🍝', n: [160, 7, 21, 5.5, 1.3], servingG: 330, servingLabel: '1 plato' },
  carne: { key: 'carne', label: 'Carne de res o cordero', emoji: '🥩', n: [220, 24, 2, 13, 0.2], servingG: 200, servingLabel: '1 porción' },
  cerdo: { key: 'cerdo', label: 'Cerdo', emoji: '🍖', n: [250, 22, 2, 17, 0], servingG: 200, servingLabel: '1 porción' },
  pollo: { key: 'pollo', label: 'Pollo o aves', emoji: '🍗', n: [195, 22, 3, 10.5, 0.2], servingG: 220, servingLabel: '1 porción' },
  pescado: { key: 'pescado', label: 'Pescado o mariscos', emoji: '🐟', n: [150, 18, 4, 7, 0.3], servingG: 220, servingLabel: '1 porción' },
  embutido: { key: 'embutido', label: 'Embutido o fiambre', emoji: '🌭', n: [300, 14, 2, 26, 0], servingG: 80, servingLabel: '1 porción' },
  huevos: { key: 'huevos', label: 'Huevos', emoji: '🍳', n: [160, 11, 2, 12, 0.3], servingG: 130, servingLabel: '1 porción' },
  sanduche: { key: 'sanduche', label: 'Sánduche o hamburguesa', emoji: '🥪', n: [250, 12, 25, 11, 1.5], servingG: 220, servingLabel: '1 unidad' },
  antojito: { key: 'antojito', label: 'Taco, burrito o humita', emoji: '🌮', n: [215, 10, 22, 9.5, 3], servingG: 250, servingLabel: '1 porción' },
  pizza: { key: 'pizza', label: 'Pizza', emoji: '🍕', n: [266, 11, 33, 10, 2.3], servingG: 220, servingLabel: '2 porciones' },
  bocadito: { key: 'bocadito', label: 'Empanada o bocadito relleno', emoji: '🥟', n: [270, 8, 28, 14, 1.5], servingG: 150, servingLabel: '2 unidades' },
  fritura: { key: 'fritura', label: 'Frituras o snack', emoji: '🍟', n: [330, 5, 38, 17, 3], servingG: 130, servingLabel: '1 porción' },
  tuberculo: { key: 'tuberculo', label: 'Papa, verde, maduro o yuca', emoji: '🥔', n: [120, 2.5, 20, 3.5, 2], servingG: 200, servingLabel: '1 porción' },
  pure: { key: 'pure', label: 'Puré o masa de almidón', emoji: '🥣', n: [115, 2.5, 22, 2, 1.5], servingG: 250, servingLabel: '1 porción' },
  pan: { key: 'pan', label: 'Pan', emoji: '🍞', n: [275, 9, 50, 4, 2.5], servingG: 70, servingLabel: '1 unidad' },
  desayuno: { key: 'desayuno', label: 'Desayuno (hot cakes, avena…)', emoji: '🥞', n: [200, 6, 28, 7, 1.5], servingG: 180, servingLabel: '1 porción' },
  ensalada: { key: 'ensalada', label: 'Ensalada', emoji: '🥗', n: [90, 3, 7, 6, 2], servingG: 220, servingLabel: '1 plato' },
  verdura: { key: 'verdura', label: 'Verduras o guarnición', emoji: '🥦', n: [70, 2.5, 8, 3.5, 2.5], servingG: 200, servingLabel: '1 porción' },
  fruta: { key: 'fruta', label: 'Fruta', emoji: '🍎', n: [55, 0.7, 13.5, 0.3, 2], servingG: 150, servingLabel: '1 porción' },
  queso: { key: 'queso', label: 'Queso o plato con queso', emoji: '🧀', n: [320, 20, 3, 26, 0], servingG: 70, servingLabel: '1 porción' },
  pastel: { key: 'pastel', label: 'Pastel, torta o dulce', emoji: '🍰', n: [370, 5, 50, 17, 1.2], servingG: 110, servingLabel: '1 porción' },
  postre_cremoso: { key: 'postre_cremoso', label: 'Flan, pudín o postre cremoso', emoji: '🍮', n: [150, 4, 22, 5, 0.3], servingG: 150, servingLabel: '1 porción' },
  postre_frito: { key: 'postre_frito', label: 'Dona, churro o buñuelo', emoji: '🍩', n: [410, 5, 48, 22, 1.5], servingG: 80, servingLabel: '1 unidad' },
  galleta: { key: 'galleta', label: 'Galletas o dulces', emoji: '🍪', n: [480, 6, 65, 22, 2], servingG: 45, servingLabel: '3 unidades' },
  helado: { key: 'helado', label: 'Helado o postre frío', emoji: '🍨', n: [200, 3.5, 26, 9.5, 0.5], servingG: 150, servingLabel: '1 copa' },
  bebida: { key: 'bebida', label: 'Bebida', emoji: '🥤', n: [55, 1, 12, 0.8, 0.5], servingG: 300, servingLabel: '1 vaso' },
  plato: { key: 'plato', label: 'Plato mixto', emoji: '🍽️', n: [160, 8, 17, 7, 1.5], servingG: 350, servingLabel: '1 plato' },
};

/** Orden en el selector "¿Qué tipo de comida es?". */
export const CATEGORY_PICKER_ORDER: readonly DishCategoryKey[] = [
  'plato', 'sopa', 'arroz', 'guiso', 'legumbres', 'pollo', 'carne', 'cerdo', 'pescado', 'pasta',
  'ensalada', 'sanduche', 'pizza', 'antojito', 'bocadito', 'fritura', 'tuberculo', 'huevos', 'desayuno',
  'pan', 'fruta', 'verdura', 'pastel', 'postre_cremoso', 'postre_frito', 'helado', 'galleta', 'bebida',
];

/**
 * Comidas regionales poco conocidas que las reglas por palabras clave no
 * reconocen. Etiquetas normalizadas (minúsculas, sin tildes), separadas por "|".
 */
const LABEL_OVERRIDES_RAW: Partial<Record<DishCategoryKey, string>> = {
  tuberculo: 'trinxat',
  huevos: 'cilbir|oeufs en meurette',
  pasta: 'strapacky|naryn|turos csusza|liangfen|laping|mlinci',
  pollo: 'flying jacob|musakhan',
  ensalada: 'koi',
  galleta: 'modjeska|havregrynskugle|sirop de liege|kwarezimal',
  postre_frito: 'gosh e fil|chhena jhili|cartellate',
  arroz: 'jambalaya|couscous|kedgeree|kushari|sekihan|kiritanpo|lemang|sadhya|vangibath|khichu|lo mai chi|pakhala|bento|osechi|nasi timbel|thai suki|sartu|hawaiian haystack|nam khao|kottu',
  sopa: 'oden|tteokguk|zoni|hochzeitssuppe|peppersoup|czernina|imoni|hulatang|mykyrokka|shkedei marak|saltah|ohaw|chikhirtma|dovga|tarhana|caldillo de perro|koozh|ollebrod|shimotsukare|minestra di ceci|maccu|empal gentong|selat solo|mie kocok|nam ngiao|bagnun|ciorba de perisoare|bundevara|toyga soup|bob chorba|stracciatella|sciusceddu|brenebon|banga|ginestrata|motsunabe|hoto|acorda|sinseollo|wodzionka|ollada|buddha jumps over the wall|booyah|tekwan|keledos|leberknodel',
  guiso: 'nikujaga|baeckeoffe|new england boiled dinner|cozido a portuguesa|lapskaus|pichelsteiner|muckalica|ostropel|tochitura|sarapatel|cabidela|dobradinha|tripes a la mode de caen|pieds paquets|afelia|chakhchoukha|tharid|dimlama|calulu|tongseng|rinflajs|farikal|tavce gravce|caparrones|kig ha farz|fusi|manestra|ciulama|chanakhi|piti|bull roast|keskek|bint al sahn|miyan kuka|efo riro|tempoyak|kuchmachi|baghali ghatogh|ladob|sarburma|mas riha|majjige huli|pachi pulusu|kabuni|jhunka|mrouzia|tahri|dhondas|chaudin|fahsa|tatws pum munud|mala mogodu|podvarak',
  carne: 'svickova|kuurdak|mu kratha|kokoretsi|smoked meat|pemmican|saltimbocca|vitello tonnato|skilpadjies|horumonyaki|konro|chislic|gepuk|gored gored|bo nuong la lot|bo 7 mon|bo luc lac|meat from tiblica|rostbratel|millionbof|poc chuc|carne a la tampiquena|carne pizzaiola|veal orloff|calf s liver and bacon|aspic|pihtije|pork jelly|jambon persille|sautéed reindeer|sauteed reindeer|smalahove|qazi|tinginys|zoque|baodu|tave kosi|mixiote|pringa|frikkadel|quzi|karniyarik|qazi',
  cerdo: 'laulau|chicharron|cochinillo|aebleflaesk|torricado|shab deg',
  pescado: 'quenelle|brandade|matelote|buridda|cappon magro|woku|asam pedas|baccala alla lucana|cabbie claw|crappit heid|paling in t groen|hinava|san nakji|kinilaw|dressed herring|tuna pot|arbroath smokie|shuizhu|yin yang fish|ambelopoulia|nanbanzuke|hoe|balchao',
  embutido: 'isterband|falukorv|fläskkorv|flaskkorv|prinskorv|debrecener|medisterpolse|slavink|chaku|caltabos|kibinai|polsa|balkenbrij|rossypottu|kalakukko|naem|sai ua|chả lụa|cha lua|lebanon bologna|glamorgan sausage|stuffed ham|chireta',
  fritura: 'cuchifritos|lekor|bakwan|punugulu|chakodi|kuli kuli|dhebra|pakora|bhaji|baji|samay baji|chataamari|khakhra|fried green tomatoes|chocolate covered potato chips',
  legumbres: 'cachupa|moin moin|umngqusho|frejon|feijao de oleo de palma|acaraje|dhokla|litti|fatteh|lablabi|douzhi|kinema|natto|gofio|chim chum',
  pan: 'pa amb tomaquet|coca|taralli|pathiri|bakarkhani|bolo do caco|korovai|wotou|crescentina modenese|borlengo|fouee|yufka|pampushka|lazarakia|folar|himbasha|ka ak|kalach|sgabeo|tortell|casatiello|pane carasau|mealie bread|cockle bread|stottie cake|spoonbread|bazin|kisra|fit fit|kitcha|sanna|kolach|zopf|hornazo|sardenara|pizokel|pisarei e faso|talo|sabaayad|schuxen|lapa',
  sanduche: 'fluffernutter|hot brown|carrozza|welsh rarebit|dyrlaegens natmad|brotzeit|limburger sandwich|st paul sandwich|gerber sandwich|horseshoe sandwich|chow mein sandwich|fried brain sandwich|sealed crustless sandwich|sandwich loaf|cheese dream|bamischijf|runza|bonus jack|turkey devonshire|fool s gold loaf',
  bocadito: 'flaouna|placinta|zelnik|medimurska gibanica|zagorski strukli|vatrushka|pastry heart|ox tongue pastry|patatnik|kolokythopita|karydopita|sambusa|bolani|qutab|khuushuur|chebureki|kutab|panada|saleeg|kibbeh|enne gai|meeshay|nan gyi thohk|ohn no khao swe|mont di|khauk swe thoke|rat na|lo mai gai|chai tow kway|bánh bột lọc|banh bot loc|banh beo|banh chung|thapthim krop|bolo de arroz|zhaliang|pie tee|pate aux pommes de terre',
  desayuno: 'biscuits and gravy|upma|sabudana khichadi|ghari|dahi vada|kombdi vade|chadachadi|kaipen|khatkhate|khichdi|jolpan|poha|ga at|panjiri|kuluban',
  pastel: 'shortcake|spotted dick|jam roly poly|germknodel|brown betty|clootie|kurtoskalacs|trdelnik|sakotis|makowiec|mazurek|paska|rijstevlaai|vlaai|smulpaj|zeeuwse bolus|mattentaart|couque de dinant|spongata|roccoco|amandine|tufahije|tilkut|anarsa|khaja|thekua|gujia|kozhukkatta|sukhdi|churma|boondi|pootharekulu|kalu dodol|sachima|gozinaki|tangyuan|mucenici|sultsina|cocada amarela|fios de ovos|bolo de mel|rigo jancsi|rab cake|press cake|dripping cake|cottage pudding|eve s pudding|jam roly poly|malva pudding|suet pudding|sussex pond pudding|figgy pudding|persimmon pudding|malvern pudding|tipsy cake|mother in law|hoppang|dampfnudel|buchteln|vatrushka|quarkkaulchen|higashi|erkuai|kulolo|kutia|mammi|chongos zamoranos|capirotada|coyotas|sopaipilla|sfouf|makroudh|kalakand|chhena poda|chhena gaja|poornalu|ponganalu|sunnundallu|arisa pitha|enduri pitha|kakara pitha|ghevar|lakhamari|kansar|pustakari|magenbrot|cornulete|tortas de aceite|mustacciuoli|panellets|diples|finikia|knedle|kucinai|kuciukai|fuling jiabing|yin si juan|guaiwei|nut roll|kringle|bananas foster|cherries jubilee|baked alaska|happy faces|s more|haystack|protein bar|moustalevria|slatko|rozata|tilkut|daheen|ruske kape|zemlovka|bananas|semla|pastiera|sklandrausis|shekerbura|thong yip|carac|khabees|pitsi pitsi|patoleo|ronttonen',
  postre_cremoso: 'haupia|flummery|shrikhand|chhena kheeri|buttermilk koldskal|kissel|rodgrod|braendende kaerlighed|cafe liegeois|jiuniang|tapai|sago|thiakry|assidat zgougou|asida|amanatto|turo rudi|spettekaka|rote grutze|mahalabia|rossypottu|paskha|braendende kaerlighed|mango sticky rice',
  pure: 'ambuyat|kenkey|konkonte|dhindo|kondowole|fufu|tuo zaafi|akple|banku|eba|amala|wachipa|popara|kacamak|zganci|frangollo|dodo ikire|seswaa|gofio',
  verdura: 'laverbread|ulam|lawar|urnebes|tirokafteri|cacik|serundeng|buntil|botok|choila|jeow bong|sataras|satara s|spanakorizo|minchee|mostarda|kralan|koba|geng|mas riha|tsukudani|santula|cacik|romeritos|zarangollo|green bean casserole',
  queso: 'queijo do pico|raclette|smazeny syr|ekuru|cacik',
  bebida: 'coyotas',
};

export const LABEL_OVERRIDES: ReadonlyMap<string, DishCategoryKey> = (() => {
  const map = new Map<string, DishCategoryKey>();
  for (const [cat, words] of Object.entries(LABEL_OVERRIDES_RAW) as [DishCategoryKey, string][]) {
    for (const w of words.split('|')) if (w && !map.has(w)) map.set(w, cat);
  }
  return map;
})();

/**
 * Reglas por palabras clave sobre la etiqueta del modelo (en inglés,
 * normalizada). Se evalúan en orden: las más específicas primero.
 */
export const CATEGORY_RULES: readonly { cat: DishCategoryKey; re: RegExp }[] = [
  { cat: 'embutido', re: /\b(black pudding|blood sausage|morcilla|moronga|blodpalt|mustamakkara|kaszanka)\b/ },
  { cat: 'postre_cremoso', re: /\b(jello|snickers|watergate|cookie|frogeye|fruit|ambrosia) salad\b|\bglorified rice\b/ },
  { cat: 'bebida', re: /\b(smoothie|juice|kompot|kissel|lassi|falooda|tea|coffee|milkshake|shake|drink|horchata|chicha|lemonade|kvass|boza|sharbat|morocho)\b/ },
  { cat: 'sopa_crema', re: /\b(bisque|chowder|vichyssoise|cream soup|veloute)\b/ },
  { cat: 'sopa', re: /\b(soup|sopa|caldo|broth|consomme|potage|ciorba|chorba|shorba|guk|tang|jjigae|jeongol|nabe|pho|ramen|laksa|borscht|borsch|gazpacho|minestrone|ukha|shchi|solyanka|rassolnik|okroshka|harira|menudo|pozole|sancocho|locro|zuppa|soto|hot pot|shabu shabu|sukiyaki|congee|zosui|cawl|potee|garbure|tourin|magiritsa|avgolemono|tarator|caldeirada|escudella|chupe|ajiaco|bouillabaisse|cioppino|gumbo|harees)\b/ },
  { cat: 'postre_frito', re: /\b(doughnut|donut|churro|beignet|funnel cake|fried dough|sopaipilla|bunuelo|youtiao|puff puff|sfenj|lokma|jalebi|imarti|balushahi|oliebol|berliner|paczki|krofne|fritule|cronut|malasada|langos|bomboloni|calas)\b/ },
  { cat: 'helado', re: /\b(ice cream|sundae|gelato|kulfi|frozen yogurt|sorbet|sorbetes|shaved ice|shave ice|kakigori|halo halo|ais kacang|knickerbocker|banana split|semifreddo|granita|paleta)\b/ },
  { cat: 'pizza', re: /\b(pizza|flammekueche|pissaladiere|manakish|lahmacun|calzone|stromboli|tlayuda|pide)\b/ },
  { cat: 'bocadito', re: /\b(meat|pork|pot|chicken|shepherd|cottage|fish|scotch|rabbit|steak|mince|game|cheese|potato) pie\b|\b(dumpling|jiaozi|gyoza|wonton|har gow|shumai|xiaolongbao|momo|mandu|manti|pierogi|pelmeni|vareniki|khinkali|ravioli|tortellini|empanada|samosa|pastel|patty|pasty|pirozhki|pirog|borek|burek|spanakopita|tiropita|banitsa|gozleme|knish|croquette|korokke|coxinha|arancini|kibbeh|falafel|spring roll|egg roll|cha gio|popiah|lumpia|bolani|qutab|chebureki|kachori|bonda|vada|pakora|bhaji|bao|baozi|nikuman|siopao|tamal|tamale)\b/ },
  { cat: 'galleta', re: /\b(cookie|biscotti|macaron|shortbread|snickerdoodle|speculaas|stroopwafel|wafer|amaretti|koulourakia|krumkake|madeleine|brandy snaps|candy|candied|toffee|brittle|nougat|turron|fudge|caramel|taffy|liquorice|licorice|marzipan|praline|chikki)\b/ },
  { cat: 'pastel', re: /\b(cake|torte|gateau|cheesecake|pie|tart|tarte|strudel|cobbler|crumble|crisp|brownie|blondie|baklava|kanafeh|basbousa|halva|halwa|meringue|pavlova|eclair|profiterole|cannoli|mille feuille|croquembouche|babka|panettone|stollen|kringle|kouign|danish|bun|muffin|cupcake|scone|mochi|dango|daifuku|manju|taiyaki|mooncake|jamun|rasgulla|barfi|burfi|ladoo|laddu|sandesh|chomchom|tteok|nian gao|roll cake|swiss roll|yule log|trifle|tiramisu|dessert|sweet|pitha|kuih|puto|suman)\b/ },
  { cat: 'postre_cremoso', re: /\b(pudding|flan|custard|creme|panna cotta|mousse|kheer|tapioca|mahallebi|muhallebi|natilla|rabri|basundi|souffle|bavarian cream|floating island|parfait|jelly)\b/ },
  { cat: 'antojito', re: /\b(taco|burrito|quesadilla|enchilada|chimichanga|fajita|gordita|sope|huarache|tlacoyo|chalupa|tostada|tamale|arepa|pupusa|humita|nachos|chilaquiles|elote|panucho|salbute|memela)\b/ },
  { cat: 'sanduche', re: /\b(sandwich|burger|hamburger|cheeseburger|hot dog|hotdog|dog|hoagie|po boy|torta|cemita|pambazo|bocadillo|panini|wrap|gyro|shawarma|doner|muffuletta|melt|sloppy joe|francesinha|mitraillette|smorrebrod|lobster roll|pork roll|sausage roll)\b/ },
  { cat: 'arroz', re: /\b(rice|arroz|risotto|paella|biryani|pilaf|pilau|plov|pulao|jollof|nasi|bap|bibimbap|donburi|gohan|chahan|chaufa|chaulafan|kabsa|majboos|mandi|maqluba|onigiri|sushi|kimbap|gimbap|khichdi|khichuri|puliyogare|chitranna|lontong|ketupat|com tam|xoi|zongzi|galinhada)\b|\b(?!london\b)\w+don\b/ },
  { cat: 'pasta', re: /\b(pasta|spaghetti|lasagne|lasagna|macaroni|noodle|noodles|mein|mian|udon|soba|yakisoba|pad thai|char kway teow|japchae|gnocchi|spatzle|halusky|tagliatelle|fettuccine|penne|linguine|carbonara|bolognese|pappardelle|orecchiette|malloreddus|pansotti|pizzoccheri|garganelli|passatelli|tetrazzini|vermicelli|misua|lamian|liangpi|kesme|cumian|chow fun|shahe fen|lai fun|kugel|fideua)\b/ },
  { cat: 'ensalada', re: /\b(salad|ensalada|slaw|coleslaw|tabbouleh|fattoush|som tam|larb|yusheng|kachumbari|caprese|nicoise|waldorf|cobb|gado gado|pecel|urap|lalab|rojak|kosambari|namul|asinan|chwinamul|pkhali|salata|salade|insalata|ceviche|aguachile)\b/ },
  { cat: 'embutido', re: /\b(sausage|salami|chorizo|wurst|worst|korv|kielbasa|bratwurst|frankfurter|mortadella|bologna|salchicha|longaniza|chistorra|merguez|boerewors|andouille|andouillette|boudin|pepperoni|prosciutto|jamon|ham|bacon|pancetta|cecina|salo|leberkase|landjager|fuet|botifarra|loukaniko|ciauscolo|cudighi|sai ua|chinese sausage|pate|terrine|foie gras|scrapple|goetta|spam|rullepolse|pinnekjott|ciccioli|bakkwa|kilishi|skilandis|chicharron)\b/ },
  { cat: 'fritura', re: /\b(fries|chips|crisps|tostones|patacon|onion ring|nugget|tenders|fingers|popcorn|hushpupp|mozzarella sticks|bombay mix|cracker|pretzel|corn dog|tater|potato skins|wedges|home fries|hash brown|latke|frikandel|kroket|tempura|fried|frito|frita)\b/ },
  { cat: 'huevos', re: /\b(egg|eggs|omelette|omelet|frittata|shakshouka|shakshuka|menemen|huevos|cilbir|tamagoyaki|chawanmushi|gyeran|benedict|scrambled|quiche)\b/ },
  { cat: 'desayuno', re: /\b(pancake|waffle|crepe|french toast|porridge|oatmeal|muesli|granola|cereal|syrniki|blini|poffertjes|hotcake|dutch baby|pannenkoek|palatschinke|racuchy|kaya toast|congee)\b/ },
  { cat: 'pure', re: /\b(fufu|ugali|banku|kenkey|eba|amala|pap|nshima|nsima|sadza|polenta|grits|mamaliga|funge|tuwo|asida|kokonte|ogi|akple|omo tuo|garri|gari|attieke|kacamak|zganci|ragi mudde|mashed|puree|colcannon|champ|stoemp|aligot|mash)\b/ },
  { cat: 'pan', re: /\b(bread|loaf|roll|bagel|baguette|ciabatta|focaccia|brioche|croissant|naan|roti|chapati|paratha|puri|luchi|bhatura|pita|lavash|injera|tortilla|bolillo|mollete|challah|rye|pumpernickel|cornbread|biscuit|pan|pao|broa|khubz|pogaca|simit|bing|mantou|shaobing|anpan|melonpan|piadina|farl|bannock|johnnycake|dosa|idli|appam|puttu|idiyappam|khachapuri|lobiani)\b/ },
  { cat: 'legumbres', re: /\b(bean|beans|frijol|frejol|lentil|lentils|dal|daal|dhal|rajma|chana|chole|chickpea|garbanzo|feijoada|fabada|cassoulet|menestra|fasolada|fasole|pasulj|lobio|gigandes|revithia|ful|foul|frijoles|habichuelas|hoppin|succotash|hummus|misal|usal|ghugni|shiro)\b/ },
  { cat: 'curry', re: /\b(curry|masala|korma|vindaloo|makhani|karahi|rogan josh|jalfrezi|tikka|saag|palak|paneer|kadhi|rendang|gulai|massaman|phanaeng|panang|kaeng|gaeng|kare|kari|xacuti|qeema|keema|nihari|haleem)\b/ },
  { cat: 'guiso', re: /\b(stew|guiso|estofado|seco|goulash|gulyas|ragout|ragu|tagine|tajine|mafe|maafe|yassa|ndole|moambe|egusi|wat|wot|chili|feijoada|adobo|kaldereta|afritada|caldereta|bourguignon|stroganoff|paprikash|fricassee|fricasse|blanquette|coq au vin|navarin|daube|carbonade|hachee|stoofvlees|stifado|kokkinisto|giouvetsi|yahni|khoresh|ghormeh|fesenjan|gheimeh|chakapuli|satsivi|kharcho|ropa vieja|picadillo|sudado|encocado|moqueca|vatapa|caruru|mole|pipian|tinga|chilorio|rajas|braised|braise|kho|nimono|jjim|bokkeum|hotdish|casserole)\b/ },
  { cat: 'verdura', re: /\b(vegetable|vegetables|veggie|greens|spinach|kale|collard|cabbage|broccoli|cauliflower|eggplant|aubergine|zucchini|squash|pumpkin|okra|bhindi|asparagus|artichoke|carciofi|mushroom|tofu|tempeh|seitan|nopal|nopalito|chard|bok choy|kimchi|sauerkraut|pickle|pickled|tsukemono|gundruk|namasu|curtido|achar|stir fry|stir fried|ratatouille|pisto|caponata|escalivada|piperade|zaalouk|matbukha|baba ghanoush|guacamole|pico de gallo|salsa|tomato|corn|sprout|pepper|peppers|douhua|tahu|aloo gobi)\b/ },
  { cat: 'tuberculo', re: /\b(potato|potatoes|patata|yam|cassava|yuca|taro|plantain|maduro|sweet potato|camote|batata|rosti|gratin|dauphinois|tartiflette|stamppot|boxty|kopytka|knodel|kroppkaka|kartoffel|aloo|papas)\b/ },
  { cat: 'pescado', re: /\b(fish|seafood|shrimp|prawn|crab|lobster|squid|calamari|octopus|clam|clams|mussel|mussels|oyster|oysters|scallop|conch|salmon|tuna|cod|bacalao|bacalhau|haddock|herring|sardine|anchovy|mackerel|eel|unagi|trout|tilapia|swordfish|sashimi|poke|gravlax|lox|kipper|smokie|rollmops|lutefisk|rakfisk|fesikh|masgouf|scampi|etouffee|sea cucumber|sea urchin|uni|roe|caviar|ikura|mentaiko|tarama|karasumi|ankimo|fugu|moules|escargot|cuttlefish|stingray|catfish|carp|perch|pike|sole|halibut|snapper|huachinango|grouper|amok|machher|shiokara|cincalok|beondegi)\b/ },
  { cat: 'pollo', re: /\b(chicken|pollo|hen|ayam|galinha|poulet|turkey|pavo|duck|goose|quail|pigeon|squab|capon|wing|wings|yakitori|tandoori|karaage|turducken)\b/ },
  { cat: 'cerdo', re: /\b(pork|cerdo|chancho|lechon|pernil|hornado|fritada|carnitas|cochinita|al pastor|char siu|siu yuk|babi|tonkatsu|jokbal|bossam|samgyeopsal|schweinshaxe|porchetta|ribs|belly|kakuni|dongpo|suckling pig|flaesk|flaeskesteg|schnitzel|kotlet)\b/ },
  { cat: 'carne', re: /\b(beef|steak|carne|bulgogi|galbi|kalbi|brisket|veal|lamb|mutton|goat|lomo|churrasco|asado|barbacoa|birria|machaca|picanha|london broil|tafelspitz|sauerbraten|rouladen|bistek|bife|filet|tenderloin|ribeye|sirloin|oxtail|tongue|lengua|suadero|tripe|tripa|mondongo|gopchang|makchang|yakiniku|jingisukan|kleftiko|mechoui|kofta|kebab|kabab|shashlik|souvlaki|suya|sosatie|skewer|pincho|anticucho|meatball|meatballs|meatloaf|salisbury|cevapi|pljeskavica|cutlet|escalope|milanesa|reindeer|venison|rabbit|liver|kidney|sweetbread|brain|qazi|kitfo|tartare|burnt ends|shank)\b/ },
  { cat: 'fruta', re: /\b(fruit|fruta|apple|banana|mango|papaya|pineapple|melon|watermelon|grape|berry|berries|strawberry|orange|citrus|kiwi|peach|pear|plum|cherry|cherries|fig|date|guava|guayaba|passion fruit|pitahaya|dragon fruit|lychee|rambutan|durian|jackfruit|coconut|rhubarb)\b/ },
  { cat: 'queso', re: /\b(cheese|queso|fondue|raclette|halloumi|obatzda|smazeny syr|frico|gbejna|tirokafteri|ekuru)\b/ },
];
