// What the app knows about food. One bilingual table (English and Dutch) that
// drives four things: the drawn covers, searching across languages ("kip"
// finds "chicken"), the aisles on the shopping list, and showing which
// ingredients a cooking step needs. Pure functions, no DOM. Tested in tests/.

import { normalize, splitIngredient, isHeading } from './quantity.js';

export const AISLES = [
    ['produce', 'Vegetables & fruit'],
    ['bakery', 'Bread'],
    ['meat', 'Meat & fish'],
    ['dairy', 'Dairy & eggs'],
    ['pantry', 'Pasta, rice & cans'],
    ['spices', 'Herbs, spices & oil'],
    ['baking', 'Baking & sweet'],
    ['drinks', 'Drinks'],
    ['frozen', 'Frozen'],
    ['other', 'Everything else'],
];

// id | drawing | aisle | weight on a cover | words
// Weight: 3 carries a dish, 2 supports it, 1 is in everything, 0 is never drawn.
// A word also matches its simple plural. "kip*" matches the start of a word,
// "*gehakt" the end. Longer phrases win over shorter ones, and what they match
// is used up: "peanut butter" is not butter.
const TABLE = `
-|||0|room temperature|kamertemperatuur|on the side|baking paper|bakpapier|baking parchment|parchment paper|to serve|om te serveren
chicken|chicken|meat|3|chicken|kip*|hen|drumstick|poussin|*kip
turkey|chicken|meat|3|turkey|kalkoen*
duck|chicken|meat|3|duck|eend|eendenborst*|confit de canard
beef|steak|meat|3|beef|steak|rund*|biefstuk*|entrecote|ossenhaas|sukade*|bavette|short rib|brisket|stoofvlees|riblap*
mince|steak|meat|3|mince|minced beef|ground beef|minced pork|ground pork|minced meat|ground meat|gehakt*|*gehakt|meatball
pork|steak|meat|3|pork|varken*|pulled pork|tenderloin|procureur|speklap*|spare rib|sparerib*|schnitzel
lamb|steak|meat|3|lamb|lam|lams*
sausage|bacon|meat|3|sausage|worst*|*worst|chorizo|merguez|salami|nduja
bacon|bacon|meat|2|bacon|spek*|*spek|pancetta|guanciale|lardon|ham|prosciutto|parmaham|serranoham|katenspek|ontbijtspek
fish|fish|meat|3|fish|vis|visfilet*|cod|kabeljauw*|haddock|schelvis|sea bass|zeebaars*|trout|forel*|halibut|heilbot|tilapia|pangasius|mackerel|makreel|sardine|sardientje|herring|haring|sole|tong|plaice|schol
salmon|fish|meat|3|salmon|zalm*
tuna|fish|meat|3|tuna|tonijn*
anchovy|fish|pantry|2|anchovy|anchovies|ansjovis*|anchovy fillet
shrimp|shrimp|meat|3|shrimp|prawn|garnaal|garnalen|gamba|scampi|langoustine|lobster|kreeft|crab|krab
shellfish|shrimp|meat|3|mussel|mosselen|clam|vongole|scallop|coquille|squid|inktvis*|calamari|octopus
stock|pot|pantry|0|stock|broth|bouillon*|*bouillon|fond|chicken stock|chicken broth|chicken bouillon|beef stock|beef broth|vegetable stock|vegetable broth|fish stock|kippenbouillon*|runderbouillon*|groentebouillon*|visbouillon*|stock cube|chicken stock cube|vegetable stock cube
fishsauce|bottle|pantry|0|fish sauce|vissaus|oyster sauce|oestersaus
egg|egg|dairy|1|egg|ei|eieren|eitjes|eidooier*|eigeel|eiwit*|egg yolk|egg white
milk|milk|dairy|1|milk|melk|*melk|buttermilk|karnemelk|soy milk|sojamelk|oat milk|havermelk|almond milk|amandelmelk
coconutmilk|coconut|pantry|2|coconut milk|coconut cream|kokosmelk|kokosroom|santen
condensed|milk|baking|1|condensed milk|gecondenseerde melk|evaporated milk
cream|milk|dairy|1|cream|double cream|heavy cream|whipping cream|single cream|room|slagroom|kookroom|creme fraiche|sour cream|zure room
yoghurt|yoghurt|dairy|2|yoghurt|yogurt|*yoghurt|kwark|skyr|kefir|labneh|tzatziki
cheese|cheese|dairy|2|cheese|kaas|*kaas|cheddar|gouda|gruyere|emmental*|comte|brie|camembert|gorgonzola|roquefort|parmesan|parmezaan*|parmigiano*|parmigiano reggiano|pecorino|pecorino romano|grana padano|geraspte kaas|raclette
softcheese|cheese|dairy|2|mozzarella|burrata|ricotta|mascarpone|feta|halloumi|cream cheese|roomkaas|cottage cheese|huttenkase|goat cheese|geitenkaas|paneer
butter|butter|dairy|1|butter|boter|roomboter|margarine|ghee|bakboter|unsalted butter|ongezouten boter
tofu|tofu|produce|3|tofu|tempeh|tempe|seitan|tahoe
tomato|tomato|produce|3|tomato|tomaat|tomaten|*tomaat|*tomaten|tomaatje|tomaatjes|*tomaatjes
tomatotin|tomato|pantry|2|canned tomato|tinned tomato|chopped tomatoes|peeled tomatoes|crushed tomatoes|can of tomatoes|cans of tomatoes|tomato passata|passata|tomatenblokjes|gepelde tomaten|blik tomaten|blikken tomaten|tomato puree|tomato paste|tomatenpuree|tomato sauce|tomatensaus|sun dried tomato|zongedroogde tomaten|ketchup|diced tomatoes
lemon|lemon|produce|2|lemon|citroen*|lemon juice|lemon zest
lime|lime|produce|2|lime|limoen*|kaffir lime leaf
lemongrass|leek|produce|1|lemongrass|lemon grass|citroengras|sereh
orange|orange|produce|2|orange|sinaasappel*|mandarin|mandarijn*|clementine|grapefruit|orange juice
garlic|garlic|produce|1|garlic|knoflook*|look|clove garlic|cloves garlic|garlic clove|teen knoflook|tenen knoflook|knoflookteen|knoflooktenen|teentje knoflook|teentjes knoflook
garlicpowder|garlic|spices|0|garlic powder|onion powder|knoflookpoeder|uienpoeder
onion|onion|produce|1|onion|ui|uien|uitje|uitjes|shallot|sjalot*|red onion|rode ui
springonion|leek|produce|1|spring onion|scallion|green onion|lente ui|lente uien|lente uitjes|lenteui*|bosui|bosuitje|bosuitjes|bosuien|chive|bieslook
leek|leek|produce|3|leek|prei|preien
carrot|carrot|produce|2|carrot|wortel*|worteltje|winterpeen|bospeen|peen|parsnip|pastinaak
chili|chili|produce|2|chili|chilli|chile|chilies|chillies|jalapeno|red chili|rode peper|rode pepers|groene peper|spaanse peper|chilipeper|pepers|rawit|habanero|birds eye chili
chiliflakes|chili|spices|0|chili flake|chilli flake|red pepper flakes|chilivlokken|chilipoeder|chili powder|cayenne*|cayenne pepper|gochugaru
hotsauce|chili|pantry|1|sambal*|sriracha|harissa|gochujang|hot sauce|chilisaus|sweet chili sauce|tabasco|curry paste|currypasta|red curry paste|green curry paste
pepper|pepper|produce|3|bell pepper|peppers|red pepper|yellow pepper|green pepper|red bell pepper|yellow bell pepper|green bell pepper|orange bell pepper|paprika|paprikas|puntpaprika|pointed pepper|rode paprika|gele paprika
paprikaspice|spice|spices|0|smoked paprika|sweet paprika|paprika powder|paprikapoeder|gerookte paprikapoeder|ground paprika|tsp paprika|tbsp paprika|teaspoon paprika|tablespoon paprika|tl paprika|el paprika|gerookt paprikapoeder
blackpepper|spice|spices|0|pepper|peper|black pepper|white pepper|zwarte peper|witte peper|peppercorn|peperkorrel|versgemalen peper
salt|spice|spices|0|salt|zout|zeezout|sea salt|table salt|kosher salt|flaky salt
mushroom|mushroom|produce|3|mushroom|champignon|champignons|paddenstoel|paddenstoelen|paddestoelen|shiitake|oesterzwam*|portobello|chestnut mushroom|kastanjechampignon*|porcini|eekhoorntjesbrood|cantharel*
spinach|greens|produce|3|spinach|spinazie*|kale|boerenkool|swiss chard|snijbiet|cavolo nero|palmkool
lettuce|greens|produce|2|lettuce|sla|*sla|salad leaves|rocket|arugula|rucola|andijvie|endive|witlof|chicory|watercress|waterkers|little gem|romaine
cabbage|greens|produce|3|cabbage|kool|*kool|pak choi|bok choy|paksoi|brussels sprout|spruit|spruiten|spruitjes|coleslaw|zuurkool|sauerkraut|kimchi
broccoli|broccoli|produce|3|broccoli|bimi|tenderstem
cauliflower|broccoli|produce|3|cauliflower|bloemkool*|romanesco
aubergine|aubergine|produce|3|aubergine|eggplant
courgette|cucumber|produce|3|courgette|zucchini
cucumber|cucumber|produce|2|cucumber|komkommer*|gherkin|augurk*|cornichon
avocado|avocado|produce|3|avocado|guacamole
potato|potato|produce|3|potato|potatoes|aardappel*|aardappelen|krieltjes|fries|friet|frieten|patat
sweetpotato|potato|produce|3|sweet potato|sweet potatoes|zoete aardappel*
corn|corn|produce|2|corn|sweetcorn|mais*|maiskolf|corn on the cob
pumpkin|pumpkin|produce|3|pumpkin|pompoen*|squash|butternut|butternut squash|flespompoen
peas|peas|produce|2|pea|erwt|erwten|erwtjes|doperwt*|sugar snap|sugarsnap*|snow pea|peultjes|green bean|sperzieboon|sperziebonen|haricots verts|edamame|broad bean|tuinbonen|snijbonen
beet|beet|produce|3|beetroot|beet|biet|bieten|bietjes|rode bieten|radish|radijs|radijsjes
celery|leek|produce|1|celery|bleekselderij|selderij|celeriac|knolselderij|fennel|venkel*|asparagus|asperge|asperges
ginger|ginger|produce|1|ginger|gember|gemberwortel|galangal|laos|fresh ginger|verse gember
gingerpowder|ginger|spices|0|ground ginger|gemberpoeder|djahe
basil|basil|produce|2|basil|basilicum*|mint|munt|muntblaadjes|pesto
parsley|basil|produce|1|parsley|peterselie*|coriander|koriander|cilantro|fresh coriander|dill|dille|tarragon|dragon|kervel|fresh herbs|verse kruiden
driedherb|thyme|spices|0|dried basil|dried oregano|gedroogde oregano|oregano|dried thyme|gedroogde tijm|italian seasoning|italiaanse kruiden|bay leaf|bay leaves|laurier*|laurierblad|laurierblaadje|mixed herbs|dried parsley
thyme|thyme|produce|2|thyme|tijm|rosemary|rozemarijn|sage|salie|sprig of thyme|takjes tijm
apple|apple|produce|3|apple|appel|appels|appeltjes|pear|peer|peren|goudreinet*|elstar
banana|banana|produce|3|banana|banaan|bananen|plantain
strawberry|strawberry|produce|3|strawberry|strawberries|aardbei*|raspberry|raspberries|framboos|frambozen
berries|berries|produce|3|berry|berries|blueberry|blueberries|blackberry|blackberries|blauwe bes|blauwe bessen|bosbes|bosbessen|bessen|bramen|cranberry|cranberries|cherry|cherries|kers|kersen|grape|druif|druiven
peach|peach|produce|3|peach|perzik*|nectarine|apricot|abrikoos|abrikozen|mango|mangos|mangoes|papaya|plum|pruim|pruimen
pineapple|lemon|produce|2|pineapple|ananas|passion fruit|passievrucht|melon|meloen|watermelon|watermeloen
coconut|coconut|baking|2|coconut|kokos|desiccated coconut|kokosrasp|geraspte kokos
pomegranate|berries|produce|2|pomegranate|granaatappel*
dates|nuts|baking|2|date|dadel|dadels|medjool dates|fig|vijg|vijgen|prune|raisin|rozijn|rozijnen|sultana|currants|krenten
spaghetti|pasta|pantry|3|pasta|spaghetti|linguine|tagliatelle|penne|rigatoni|fusilli|macaroni|farfalle|orzo|pappardelle|fettuccine|bucatini|lasagne*|lasagna|lasagnebladen|gnocchi|ravioli|tortellini|conchiglie|orecchiette
noodles|pasta|pantry|3|noodle|noedel|noedels|*noedels|mie|bami|udon|soba|ramen|vermicelli|rice noodle|rijstnoedels|mihoen|egg noodle
rice|rice|pantry|2|rice|rijst|*rijst|risotto rice|risottorijst|basmati|arborio|carnaroli|jasmine rice
grains|rice|pantry|2|couscous|bulgur|quinoa|barley|gerst|parelgort|farro|freekeh|polenta|spelt
chickpeas|beans|pantry|3|chickpea|kikkererwt|kikkererwten|hummus|houmous|falafel
lentils|beans|pantry|3|lentil|linzen|linzensoep|dal|dhal|dahl
beans|beans|pantry|3|bean|bonen|boon|*bonen|kidney bean|kidneybonen|black bean|zwarte bonen|white bean|witte bonen|cannellini bean|cannellinibonen|butter bean|pinto bean|borlotti bean|baked beans
flour|wheat|baking|1|flour|bloem|*bloem|meel|*meel|all purpose flour|plain flour|self raising flour|zelfrijzend bakmeel|cornstarch|cornflour|corn flour|maizena|maiszetmeel|almond flour|amandelmeel|semolina|griesmeel
oats|wheat|baking|2|oat|oats|rolled oats|haver|havermout|muesli|granola
yeast|wheat|baking|0|yeast|gist|baking powder|bakpoeder|baking soda|bicarbonate of soda|baksoda|zuiveringszout|dried yeast|instant yeast
breadcrumbs|bread|pantry|0|breadcrumb|bread crumbs|panko|paneermeel|crouton
dough|bread|dairy|2|puff pastry|bladerdeeg|filo|filodeeg|pizza dough|pizzadeeg|shortcrust|pastry|pie crust|croissantdeeg
sugar|honey|baking|0|sugar|suiker|*suiker|brown sugar|icing sugar|powdered sugar|caster sugar|granulated sugar|basterdsuiker|poedersuiker|rietsuiker|palmsuiker|palm sugar
honey|honey|baking|1|honey|honing|maple syrup|ahornsiroop|agave|agavesiroop|syrup|stroop|golden syrup|jam|marmalade
vanilla|cookie|baking|0|vanilla|vanille*|vanilla extract|vanilla bean|gelatin|gelatine|food coloring
chocolate|chocolate|baking|3|chocolate|chocolade|*chocolade|cocoa|cacao*|chocolate chips|cocoa powder|dark chocolate|nutella
coffee|chocolate|drinks|1|coffee|koffie|espresso|instant coffee
nuts|nuts|baking|2|nut|noot|noten|*noten|almond|amandel*|amandelen|walnut|walnoot|walnoten|cashew|cashewnoten|hazelnut|hazelnoot|hazelnoten|pecan|pistachio|pistache*|peanut|pinda|pindas|pine nut|pijnboompitten|sesame|sesam*|sesame seeds|sesamzaad|sunflower seed|pumpkin seeds|pompoenpitten|chia*|flaxseed|lijnzaad
nutbutter|nuts|pantry|2|peanut butter|pindakaas|tahini|tahin|almond butter|satay sauce|satesaus
oil|olive|spices|0|oil|olie|*olie|olive oil|olijfolie|sunflower oil|zonnebloemolie|vegetable oil|sesame oil|sesamolie|rapeseed oil|coconut oil|kokosolie|peanut oil
olive|olive|pantry|2|olive|olijf|olijven|caper|kappertje|kappertjes|kappers
vinegar|bottle|pantry|0|vinegar|azijn|*azijn|balsamic|balsamico*|balsamic vinegar|rice vinegar|wine vinegar|white wine vinegar|red wine vinegar|apple cider vinegar|mirin
soy|bottle|pantry|0|soy sauce|sojasaus|soja saus|ketjap*|kecap*|tamari|hoisin|hoisin sauce|hoisinsaus|teriyaki*|worcestershire*|worcestersaus|miso|misopasta|miso paste
mustard|honey|pantry|0|mustard|mosterd|mayonnaise|mayo|mayonaise
wine|bottle|drinks|1|wine|wijn|witte wijn|rode wijn|white wine|red wine|beer|bier|sherry|port|marsala|vermouth|cognac|brandy|rum|vodka|gin|prosecco|cider
spice|spice|spices|1|cumin|komijn*|turmeric|kurkuma|curry powder|kerriepoeder|kerrie|curry leaf|garam masala|ras el hanout|cinnamon|kaneel*|nutmeg|nootmuskaat|cardamom|kardemom|clove|kruidnagel*|saffron|saffraan|sumac|zaatar|za atar|ground coriander|ketoembar|korianderpoeder|gemalen koriander|coriander seed|star anise|steranijs|five spice|allspice|piment|fenugreek|mustard seed|mosterdzaad|spice mix|kruidenmix|tacokruiden|taco seasoning|gemalen komijn|baharat|berbere|juniper
bread|bread|bakery|2|bread|brood|*brood|baguette|ciabatta|toast|sourdough|focaccia|brioche|bun|broodje|broodjes|roll|naan|pita|pitabrood|stokbrood
tortilla|wrap|bakery|3|tortilla|tortillas|wrap|wraps|taco shell|flatbread|platbrood
frozen|peas|frozen|1|frozen peas|diepvrieserwten|ice cream|ijs|vanille ijs|ijsblokjes|frozen berries|diepvriesfruit|frozen spinach|diepvriesspinazie|frozen fruit
water||other|0|water|boiling water|kokend water|cold water|warm water|ice cubes
juice|orange|drinks|1|juice|sap|cola|coke|sparkling water|tonic|lemonade|thee|tea|green tea
`.trim();

const CONCEPTS = new Map();
const EXACT = new Map();   // phrase -> concept id
const STARTS = [];         // [prefix, id]
const ENDS = [];           // [suffix, id]
let longest = 1;

for (const line of TABLE.split('\n')) {
    const [id, art, aisle, weight, ...words] = line.split('|');
    CONCEPTS.set(id, { id, art, aisle: aisle || 'other', weight: Number(weight) });
    for (const word of words) {
        if (word.endsWith('*')) { STARTS.push([word.slice(0, -1), id]); EXACT.set(word.slice(0, -1), id); }
        else if (word.startsWith('*')) ENDS.push([word.slice(1), id]);
        else {
            EXACT.set(word, id);
            longest = Math.max(longest, word.split(' ').length);
        }
    }
}
STARTS.sort((a, b) => b[0].length - a[0].length);
ENDS.sort((a, b) => b[0].length - a[0].length);

export const getConcept = id => CONCEPTS.get(id) || null;

export const tokens = text => normalize(text).split(/[^a-z0-9]+/).filter(Boolean);

/** Simple plurals only. Enough for a kitchen: tomatoes, berries, uien. */
function singulars(word) {
    const out = [word];
    if (word.length > 3) {
        if (word.endsWith('ies')) out.push(`${word.slice(0, -3)}y`);
        if (word.endsWith('es')) out.push(word.slice(0, -2));
        if (word.endsWith('s')) out.push(word.slice(0, -1));
        if (word.endsWith('en')) out.push(word.slice(0, -2));
        if (word.endsWith('ves')) out.push(`${word.slice(0, -3)}f`);
    }
    return out;
}

function lookup(words) {
    const last = words[words.length - 1];
    const head = words.slice(0, -1).join(' ');
    for (const form of singulars(last)) {
        const id = EXACT.get(head ? `${head} ${form}` : form);
        if (id) return id;
    }
    if (words.length > 1) return null;
    for (const [prefix, id] of STARTS) if (last.startsWith(prefix)) return id;
    for (const [suffix, id] of ENDS) if (last.length > suffix.length + 1 && last.endsWith(suffix)) return id;
    return null;
}

const cache = new Map();

/** All foods named in a text, in reading order, as [{ id, at }]. */
function scan(text) {
    const key = String(text ?? '');
    if (cache.has(key)) return cache.get(key);
    const words = tokens(key);
    const used = new Array(words.length).fill(false);
    const found = [];
    for (let size = Math.min(longest, words.length); size >= 1; size--) {
        for (let i = 0; i + size <= words.length; i++) {
            if (used.slice(i, i + size).some(Boolean)) continue;
            const id = lookup(words.slice(i, i + size));
            if (!id) continue;
            used.fill(true, i, i + size);
            if (id !== '-') found.push({ id, at: i, size });
        }
    }
    found.sort((a, b) => a.at - b.at);
    if (cache.size > 6000) cache.clear();
    cache.set(key, found);
    return found;
}

export const conceptsIn = text => [...new Set(scan(text).map(hit => hit.id))];

/** The product without its preparation: "2 onions (large), chopped" -> "2 onions". */
const core = text => String(text ?? '').replace(/\([^)]*\)/g, ' ').split(/,|\bor\b/)[0];

/**
 * The one food an ingredient line is about. "Chicken stock" is stock, "olive
 * oil" is oil: in both languages the last food named is the thing you buy.
 */
export function mainConcept(text) {
    const hits = scan(core(text));
    if (hits.length === 0) return conceptsIn(text)[0] || null;
    return hits[hits.length - 1].id;
}

export function aisleOf(name) {
    const id = mainConcept(name);
    return id ? CONCEPTS.get(id).aisle : 'other';
}

export function artOf(name) {
    const id = mainConcept(name);
    return (id && CONCEPTS.get(id).art) || null;
}

// Things nearly every kitchen has. Not ticked by default when you shop.
const STAPLES = new Set(['water', 'salt', 'blackpepper', 'oil']);
export const isStaple = text => STAPLES.has(mainConcept(text));

// --- Searching ---

const recipeCache = new WeakMap();

function searchable(recipe) {
    let entry = recipeCache.get(recipe);
    if (!entry) {
        const ingredients = Array.isArray(recipe.ingredients) ? recipe.ingredients : [];
        entry = {
            title: normalize(recipe.title),
            text: normalize([recipe.title, ...ingredients, recipe.notes, recipe.source].filter(Boolean).join('\n')),
            foods: new Set([...conceptsIn(recipe.title), ...ingredients.flatMap(conceptsIn)]),
        };
        recipeCache.set(recipe, entry);
    }
    return entry;
}

// Words people type between ingredients.
const FILLER = new Set(['and', 'en', 'with', 'met', 'the', 'de', 'het', 'a', 'een', 'of', 'or']);

// Cuts, in both languages: "chicken breast" is "kipfilet".
const CUTS = { breast: ['filet', 'borst'], breasts: ['filet', 'borst'], fillet: ['filet'], filet: ['breast', 'fillet'], borst: ['breast'],
    thigh: ['dij'], thighs: ['dij'], dij: ['thigh'], dijen: ['thigh'], wing: ['vleugel'], wings: ['vleugel'], leg: ['bout', 'poot'], legs: ['bout', 'poot'], bout: ['leg'] };

/** A food word also finds the same food in the other language. */
export function matchesQuery(recipe, query) {
    const parts = tokens(query).filter((word, i, all) => all.length === 1 || !FILLER.has(word));
    if (parts.length === 0) return true;
    const { text, foods } = searchable(recipe);
    if (parts.every(word => text.includes(word))) return true;
    // A phrase such as "sweet potato" is one food, not two words.
    const covered = new Set();
    const all = tokens(query);
    for (const { id, at, size } of scan(query)) {
        if (size > 1 && foods.has(id)) all.slice(at, at + size).forEach(word => covered.add(word));
    }
    return parts.every(word => {
        if (covered.has(word) || text.includes(word) || CUTS[word]?.some(cut => text.includes(cut))) return true;
        const id = lookup([word]);
        return !!id && id !== '-' && foods.has(id);
    });
}

/** How good is a hit? Title matches come first. */
export function queryRank(recipe, query) {
    const { title } = searchable(recipe);
    return tokens(query).filter(word => title.includes(word)).length;
}

// --- Which ingredients does a step use? ---

// These words say nothing on their own: "the sauce" can be any sauce.
const VAGUE = new Set(('sauce saus paste pasta poeder powder leaves leaf blaadjes blad seeds zaad mix water piece pieces stuk stukken slice slices '
    + 'cube cubes blokjes fresh vers verse large small grote kleine medium chopped gesneden dried gedroogd gedroogde ground gemalen whole hele '
    + 'black white red green yellow zwarte witte rode groene gele extra virgin good quality ripe rijpe hot cold warm koude warme handful handvol '
    + 'can tin jar blik pot pack package clove cloves teen tenen teentjes bunch bosje sprig sprigs takjes for the and with met voor een the plus '
    + 'optional optioneel about circa split halved gehalveerd finely fijn fijngesneden grated geraspt geraspte taste smaak serve serveren oven '
    + 'pan heat vuur cooked gekookte raw rauwe baby mini skin boneless skinless unsalted salted low fat full fine coarse grof grove thick thin').split(' '));

const root = word => {
    const forms = singulars(word);
    return forms[forms.length - 1];
};

// Different forms of one food: "add the tomatoes" can mean the tinned ones.
const FAMILY = { tomatotin: 'tomato', chiliflakes: 'chili', gingerpowder: 'ginger', sweetpotato: 'potato', mince: 'beef' };
const family = id => FAMILY[id] || id;

// Rows in the table that hold several different things. "Add the dill" must not
// bring up the parsley, so here the word itself has to match.
const MIXED = new Set(['parsley', 'spice', 'driedherb', 'basil', 'thyme', 'soy', 'vinegar', 'mustard', 'softcheese', 'grains', 'celery',
    'nuts', 'hotsauce', 'wine', 'honey', 'vanilla', 'yeast', 'dates', 'berries', 'juice', 'garlicpowder', 'frozen', 'peas']);

// Words for a whole group.
const GROUPS = [
    [new Set(['meat', 'vlees']), new Set(['chicken', 'turkey', 'duck', 'beef', 'mince', 'pork', 'lamb', 'sausage'])],
    [new Set(['fish', 'vis']), new Set(['fish', 'salmon', 'tuna'])],
    [new Set(['herbs', 'kruiden']), new Set(['parsley', 'basil', 'thyme', 'driedherb'])],
    [new Set(['spices', 'specerijen']), new Set(['spice', 'paprikaspice', 'chiliflakes', 'gingerpowder'])],
    [new Set(['cheese', 'kaas']), new Set(['cheese', 'softcheese'])],
    [new Set(['nuts', 'noten']), new Set(['nuts'])],
];

// "Snijd de peper fijn" is about the chili, "voeg peper en zout toe" is not.
const CUTTING = /\b(snij\w*|hak\w*|halveer\w*|zaadjes|zaadlijsten|slic\w+|chop\w*|dic(?:e|ed|ing)|cut|seeds?|deseed\w*|halv\w+|strips?|reepjes|ringe?n?|ringetjes)\b/;
const SEASONING = /\b(salt|zout)\b\W+(?:and\b|en\b|&)?\W*(?:\w+\W+){0,2}(pepper|peper)\b|\b(pepper|peper)\b\W+(?:and\b|en\b|&)?\W*(salt|zout)\b/;

/**
 * The ingredients a step mentions, as indexes into recipe.ingredients.
 * Better one too few than a wrong one: a vague word never counts.
 */
export function ingredientsInStep(step, ingredients) {
    const words = tokens(step);
    const stepRoots = new Set(words.map(root));
    const stepFoods = new Set(conceptsIn(step).map(family));
    const grouped = new Set(GROUPS.filter(([names]) => words.some(word => names.has(word))).flatMap(([, foods]) => [...foods]));

    const lines = ingredients.map((text, index) => {
        if (isHeading(text)) return null;
        const { name } = splitIngredient(core(text));
        const roots = [...new Set(tokens(name).filter(w => w.length > 2 && !VAGUE.has(w) && !/\d/.test(w)).map(root))];
        return { index, food: mainConcept(text), roots, matched: roots.filter(word => stepRoots.has(word)) };
    }).filter(line => line && line.food !== 'water');

    const fresh = lines.filter(line => ['chili', 'pepper'].includes(line.food) && line.matched.some(word => ['peper', 'pepper'].includes(word)));
    if (stepFoods.has('blackpepper') && fresh.length > 0 && !SEASONING.test(normalize(step))
        && (CUTTING.test(normalize(step)) || !lines.some(line => line.food === 'blackpepper'))) {
        stepFoods.delete('blackpepper');
        fresh.forEach(line => stepFoods.add(family(line.food)));
    }

    const pepperLine = lines.some(line => line.food === 'pepper');
    const hits = lines.filter(({ food, roots, matched }) => {
        if (!food) return matched.length > 0;
        if (grouped.has(food)) return true;
        // English "paprika" is a spice, Dutch "paprika" is the vegetable.
        if (food === 'paprikaspice' && !pepperLine && stepRoots.has('paprika')) return true;
        if (MIXED.has(food)) return matched.length > 0;
        if (stepFoods.has(family(food))) return true;
        // "Peppers" and "pepers" are never the spice.
        if (food === 'blackpepper') return false;
        // "the thighs" for "chicken thighs": the last word, unless it is a food of its own.
        const head = roots[roots.length - 1];
        return !!head && stepRoots.has(head) && [null, food].includes(lookup([head]));
    });

    // "Flaked almonds" in the step rules out the ground ones. But "the egg yolks
    // and the whole egg" names egg twice, so there both count.
    const said = word => words.filter(w => root(w) === word).length;
    return hits.filter(line => {
        if (!line.food || grouped.has(line.food)) return true;
        const closer = hits.filter(other => other !== line && family(other.food || '') === family(line.food)
            && other.matched.length > line.matched.length && line.matched.every(word => other.matched.includes(word)));
        return closer.length === 0 || (line.matched.length > 0 && line.matched.every(word => said(word) > closer.length));
    }).map(line => line.index);
}

// --- Drawings for a cover ---

const DISHES = [
    [/\b(pizza\w*|flammkuchen)\b/, 'pizza'], [/\b(\w*burgers?)\b/, 'burger'], [/\b(tacos?|wraps?|burritos?|fajitas?|quesadillas?|enchiladas?)\b/, 'wrap'],
    [/\b(\w*cookies?|biscuits?|\w*koekjes?|koeken|speculaas\w*)\b/, 'cookie'],
    [/\b(pancakes?|pannenkoek\w*|waffles?|wafels?|poffertjes)\b/, 'butter'],
    [/\b(\w*cakes?|\w*taart\w*|tarts?|pies?|gebak|brownies?|muffins?|tiramisu|cheesecake)\b/, 'cake'],
    [/\b(\w*soups?|\w*soep|ramen|pho|broth|chowder|minestrone)\b/, 'soup'],
    [/\b(\w*stews?|\w*stoof\w*|\w*curry|goulash|chili con carne|ragu|tajine|tagine|casserole|hachee|dal|dahl|stamppot\w*|rendang|bourguignon)\b/, 'pot'],
    [/\b(\w*pasta\w*|spaghetti|carbonara|bolognese|lasagn\w+|macaroni|cacio e pepe|puttanesca|amatriciana|aglio e olio)\b/, 'pasta'],
    [/\b(risotto\w*|nasi|paella|biryani|bibimbap|sushi)\b/, 'rice'],
    [/\b(\w*brood\w*|\w*bread|toast\w*|tosti|sandwich\w*|focaccia)\b/, 'bread'],
    [/\b(omelet\w*|frittata|shakshuka|quiche|scrambled|roerei)\b/, 'egg'],
    [/\b(\w*salads?|\w*salades?)\b/, 'greens'],
];

/** Up to `limit` drawings that say what this recipe is, most telling first. */
export function coverArt(recipe, limit = 3) {
    const score = new Map();
    const add = (art, points) => { if (art) score.set(art, (score.get(art) || 0) + points); };

    const title = normalize(recipe.title);
    for (const { id, at } of scan(recipe.title)) {
        const concept = CONCEPTS.get(id);
        add(concept.art, 14 + concept.weight * 2 - at * 0.6);
    }
    for (const [pattern, art] of DISHES) if (pattern.test(title)) { add(art, 9); break; }

    const seen = new Set();
    (recipe.ingredients || []).forEach((line, i) => {
        const id = mainConcept(line);
        if (!id || seen.has(id)) return;
        seen.add(id);
        const concept = CONCEPTS.get(id);
        if (concept.weight > 0) add(concept.art, concept.weight * 2 - Math.min(i, 12) * 0.12);
    });
    const ranked = [...score].sort((a, b) => b[1] - a[1]).map(([art]) => art);
    return (ranked.length ? ranked : ['spoon', 'pot']).slice(0, limit);
}
