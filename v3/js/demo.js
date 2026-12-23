// A filled recipe book in memory, with the same interface as firebase.js.
// Loaded with `?demo`. Nothing is stored: a reload starts over.

const day = offset => {
    const d = new Date();
    d.setDate(d.getDate() + offset);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

const R = (id, title, servings, folderId, ingredients, instructions, extra = {}) => ({
    id, title, servings, folderId, ingredients, instructions, notes: '', source: '', image: '', favorite: false, ...extra,
});

const RECIPES = [
    R('carbonara', 'Spaghetti carbonara', '4 servings', 'week',
        ['400 g spaghetti', '150 g guanciale', '4 egg yolks', '1 egg', '100 g pecorino romano, finely grated', 'Black pepper', 'Salt'],
        ['Bring a large pan of salted water to the boil.', 'Cut the guanciale into strips and fry over medium heat until crisp, 8-10 minutes. Take the pan off the heat.',
            'Whisk the egg yolks, the whole egg and the pecorino with plenty of black pepper.', 'Cook the spaghetti for 9 minutes. Keep a cup of the cooking water.',
            'Toss the spaghetti through the guanciale. Off the heat, stir in the egg mixture with a splash of cooking water until glossy.', 'Serve at once with extra pecorino.'],
        { favorite: true, cooked: [day(-62), day(-24), day(-9)], notes: 'Never put the pan back on the heat after the eggs go in.' }),
    R('lemon-chicken', 'Lemon chicken with thyme', '4 servings', 'week',
        ['8 chicken thighs', '2 lemons', '6 sprigs of thyme', '6 cloves garlic', '600 g baby potatoes', '3 tbsp olive oil', 'Salt and pepper'],
        ['Heat the oven to 200 °C.', 'Halve the potatoes and toss them in a roasting tin with half of the oil and some salt.', 'Rub the chicken with the rest of the oil, the zest of 1 lemon, salt and pepper. Lay it on the potatoes.',
            'Tuck in the garlic, the thyme and the lemons in wedges.', 'Roast for 45 minutes, until the skin is crisp and the juices run clear.', 'Rest for 5 minutes and spoon the juices over.'],
        { favorite: true, cooked: [day(-31)] }),
    R('tomatensoep', 'Geroosterde tomatensoep', '6 personen', 'week',
        ['1,5 kg tomaten', '2 uien', '4 tenen knoflook', '3 el olijfolie', '750 ml groentebouillon', '1 bosje basilicum', '100 ml slagroom'],
        ['Verwarm de oven voor op 200 °C.', 'Halveer de tomaten, snijd de uien in parten en leg alles met de knoflook en olijfolie op een bakplaat.', 'Rooster 35 minuten, tot de randen donker kleuren.',
            'Doe alles met de bouillon in een pan en laat 10 minuten zachtjes koken.', 'Pureer met de basilicum glad. Roer de slagroom erdoor.'], { cooked: [day(-45)] }),
    R('miso-aubergine', 'Miso aubergine with sesame', '2 servings', 'veg',
        ['2 aubergines', '3 tbsp white miso', '1 tbsp honey', '1 tbsp rice vinegar', '1 tbsp sesame oil', '2 tbsp sesame seeds', '2 spring onions', '150 g jasmine rice'],
        ['Heat the oven to 220 °C. Halve the aubergines and score the flesh in a diamond pattern.', 'Brush with the sesame oil and roast cut side down for 20 minutes.', 'Cook the rice for 12 minutes and leave it covered.',
            'Stir the miso, honey and vinegar into a glaze. Turn the aubergines, brush them with it and grill for 5 minutes.', 'Scatter with sesame seeds and sliced spring onions. Serve with the rice.']),
    R('banana-bread', 'Banana bread', '10 slices', 'bake',
        ['3 ripe bananas', '250 g flour', '100 g butter, melted', '120 g brown sugar', '2 eggs', '1½ tsp baking powder', '75 g walnuts', 'Pinch of salt'],
        ['Heat the oven to 175 °C and line a loaf tin.', 'Mash the bananas with a fork. Beat in the butter, sugar and eggs.', 'Fold in the flour, baking powder and salt until just combined. Add the walnuts.', 'Bake for 55 minutes, until a skewer comes out clean.', 'Leave to cool in the tin for 15 minutes.'], { cooked: [day(-80), day(-16)] }),
    R('risotto', 'Mushroom risotto', '4 servings', 'veg',
        ['320 g risotto rice', '500 g mushrooms', '1 onion', '2 cloves garlic', '150 ml white wine', '1.2 l vegetable stock', '60 g butter', '80 g Parmesan', '4 sprigs of thyme'],
        ['Keep the stock warm in a small pan.', 'Fry the mushrooms in half of the butter over high heat for 8 minutes, until brown. Set aside.', 'Soften the onion and garlic for 5 minutes. Stir in the rice for 2 minutes.', 'Pour in the wine and let it cook off.', 'Add the stock a ladle at a time, stirring, for about 18 minutes.', 'Off the heat, beat in the rest of the butter and the Parmesan. Fold in the mushrooms and thyme.']),
    R('gamba', "Gamba's met knoflook en chili", '2 personen', 'week',
        ["300 g gamba's", '4 tenen knoflook', '1 rode peper', '5 el olijfolie', '1 limoen', '15 g peterselie', '1 stokbrood'],
        ['Dep de gamba\'s droog. Snijd de knoflook in plakjes en de rode peper in ringen.', 'Verwarm de olijfolie en bak de knoflook en peper 1 minuut op laag vuur.', "Voeg de gamba's toe en bak ze 3 minuten op hoog vuur.", 'Maak af met limoensap en peterselie. Serveer met stokbrood.'], { favorite: true, cooked: [day(-5)] }),
    R('pumpkin-curry', 'Pumpkin and chickpea curry', '4 servings', 'veg',
        ['800 g pumpkin', '400 g chickpeas', '400 ml coconut milk', '2 tbsp red curry paste', '1 onion', '20 g fresh ginger', '200 g spinach', '1 lime', '300 g basmati rice'],
        ['Cut the pumpkin into 3 cm cubes. Chop the onion and grate the ginger.', 'Fry the onion and ginger for 5 minutes, then the curry paste for 1 minute.', 'Add the pumpkin and coconut milk. Simmer for 20 minutes.', 'Meanwhile, cook the rice for 12 minutes.', 'Stir in the chickpeas and spinach and warm through for 3 minutes.', 'Finish with lime juice.']),
    R('salmon', 'Zalm uit de oven met venkel', '2 personen', 'week',
        ['2 zalmfilets', '1 venkelknol', '1 sinaasappel', '2 el olijfolie', '10 g dille', '250 g krieltjes'],
        ['Verwarm de oven voor op 190 °C.', 'Kook de krieltjes 15 minuten.', 'Schaaf de venkel dun en meng met sinaasappel en olijfolie in een ovenschaal.', 'Leg de zalm erop en bak 14 minuten.', 'Bestrooi met dille en serveer met de krieltjes.']),
    R('choc-cookies', 'Chocolate chip cookies', '18 cookies', 'bake',
        ['170 g butter', '150 g brown sugar', '80 g sugar', '1 egg', '1 tsp vanilla extract', '260 g flour', '½ tsp baking soda', '200 g dark chocolate', 'Flaky salt'],
        ['Brown the butter in a pan and let it cool for 10 minutes.', 'Beat with both sugars, then the egg and vanilla.', 'Fold in the flour, baking soda and the chocolate in chunks.', 'Chill the dough for 30 minutes.', 'Heat the oven to 180 °C. Shape 18 balls and bake for 11 minutes. The middle should still look soft.', 'Sprinkle with flaky salt.'], { cooked: [day(-120), day(-70), day(-40), day(-12)] }),
    R('shakshuka', 'Shakshuka', '3 servings', 'veg',
        ['1 onion', '2 red bell peppers', '3 cloves garlic', '1 tsp smoked paprika', '1 tsp cumin', '800 g canned tomatoes', '6 eggs', '100 g feta', '15 g coriander', '4 pitas'],
        ['Soften the onion and peppers in oil for 10 minutes.', 'Add the garlic, paprika and cumin for 1 minute.', 'Pour in the tomatoes and simmer for 15 minutes, until thick.', 'Make six wells, crack in the eggs, cover and cook for 6-8 minutes.', 'Crumble over the feta and coriander. Serve with pita.'], { cooked: [day(-52)] }),
    R('bietensalade', 'Bietensalade met geitenkaas', '4 personen', 'veg',
        ['500 g gekookte bieten', '150 g geitenkaas', '75 g walnoten', '100 g rucola', '1 el honing', '2 el balsamicoazijn', '3 el olijfolie'],
        ['Rooster de walnoten 4 minuten in een droge pan.', 'Klop honing, azijn en olijfolie tot een dressing.', 'Snijd de bieten in parten en meng ze met de rucola en dressing.', 'Verdeel de geitenkaas en walnoten erover.']),
    R('stoofvlees', 'Vlaams stoofvlees', '6 personen', '',
        ['1,2 kg runderriblappen', '4 uien', '50 g boter', '2 flesjes bruin bier', '2 laurierblaadjes', '4 takjes tijm', '2 sneetjes bruin brood', '2 el mosterd', '1 el bruine suiker'],
        ['Snijd het vlees in grove blokken en bak het in delen bruin in de boter.', 'Bak de uien 10 minuten in dezelfde pan.', 'Voeg het bier, de laurier en tijm toe.', 'Bestrijk het brood met mosterd en leg het op het vlees.', 'Laat 3 uur zachtjes stoven met de deksel schuin op de pan.', 'Breng op smaak met suiker, zout en peper.'], { cooked: [day(-33)] }),
    R('blueberry-pancakes', 'Blueberry pancakes', '', 'bake',
        ['200 g self-raising flour', '1 egg', '250 ml milk', '30 g butter', '150 g blueberries', 'Maple syrup, to serve'],
        ['Whisk the flour, egg and milk into a thick batter. Rest for 10 minutes.', 'Melt a little butter in a pan. Drop in spoonfuls of batter and press in some blueberries.', 'Fry for 2 minutes per side.', 'Serve with maple syrup.']),
    R('fish-tacos', 'Fish tacos with avocado', '4 servings', 'week',
        ['600 g cod', '8 small tortillas', '2 avocados', '¼ red cabbage', '2 limes', '150 ml sour cream', '1 tsp cumin', '1 tsp smoked paprika', '15 g coriander'],
        ['Shred the cabbage finely and toss it with the juice of 1 lime and some salt.', 'Mash the avocados with lime juice.', 'Rub the cod with the cumin and paprika. Fry for 3 minutes per side.', 'Warm the tortillas for 30 seconds each.', 'Fill with cabbage, avocado, fish, sour cream and coriander.']),
    R('apple-pie', 'Appeltaart van oma', '12 punten', 'bake',
        ['300 g bloem', '200 g boter', '150 g suiker', '1 ei', '1,5 kg goudreinetten', '75 g rozijnen', '2 tl kaneel', '2 el paneermeel'],
        ['Kneed bloem, boter, suiker en de helft van het ei tot een deeg. Laat het 30 minuten rusten in de koelkast.', 'Verwarm de oven voor op 175 °C.', 'Schil de appels, snijd ze in blokjes en meng met rozijnen en kaneel.', 'Bekleed de vorm met deeg, strooi er paneermeel in en vul met de appels.', 'Leg er repen deeg over en bestrijk met ei.', 'Bak de taart 1 uur en 10 minuten.'], { favorite: true, cooked: [day(-200), day(-19)] }),
].map((recipe, i) => ({ ...recipe, createdAt: `${day(-10 - i * 9)}T18:00:00.000Z` }));

const meal = (date, recipeId, order) => ({ date, recipeId, factor: 1, shopped: 0, order });

const REMOVE = Symbol('remove');
const db = window.RECIPE_DEMO?.db || {
    recipes: Object.fromEntries(RECIPES.map(recipe => [recipe.id, recipe])),
    folders: {
        week: { id: 'week', name: 'Weeknight', createdAt: '2026-01-01', order: 0 },
        veg: { id: 'veg', name: 'Vegetarian', createdAt: '2026-01-02', order: 1 },
        bake: { id: 'bake', name: 'Baking', createdAt: '2026-01-03', order: 2 },
    },
    settings: {
        shopping: {
            meals: { p1: meal(day(0), 'lemon-chicken', 1), p2: meal(day(1), 'pumpkin-curry', 2), p3: meal(day(3), 'carbonara', 3) },
            items: Object.fromEntries([['2 l', 'halfvolle melk'], ['500 g', 'tomaten'], ['1', 'komkommer'], ['4', 'bananen'], ['250 g', 'champignons'], ['1', 'volkoren brood'], ['500 g', 'spaghetti'], ['200 g', 'geraspte kaas']]
                .map(([amount, name], i) => [`s${i}`, { id: `s${i}`, amount, name, count: 0, checked: i === 6, recipeTitle: i === 4 ? 'Mushroom risotto' : '', order: i }])),
        },
    },
};
window.__db = db; // the tests look in here

const watchers = [];
const copy = value => structuredClone(value);
const notify = path => watchers.filter(w => w.path === path).forEach(w => setTimeout(w.fire));
const isMap = value => value && typeof value === 'object' && !Array.isArray(value) && value !== REMOVE;

// Same rules as Firestore's merge: maps merge deeply, lists are replaced.
function merge(target, patch) {
    for (const [key, value] of Object.entries(patch)) {
        if (value === REMOVE) delete target[key];
        // Just as in Firestore: an empty map replaces what was there.
        else if (isMap(value) && Object.keys(value).length === 0) target[key] = {};
        else if (isMap(value)) { if (!isMap(target[key])) target[key] = {}; merge(target[key], value); } else target[key] = Array.isArray(value) ? [...value] : value;
    }
}

let authCallback = () => {};
const USER = { uid: 'demo', displayName: 'Demo kitchen', email: 'demo@example.com', photoURL: '' };
const meta = { fromCache: false, pending: false, changed: true };

function watch(path, fire) {
    const watcher = { path, fire };
    watchers.push(watcher);
    setTimeout(fire);
    return () => watchers.splice(watchers.indexOf(watcher), 1);
}

export const backend = {
    onAuth(cb) { authCallback = cb; setTimeout(() => cb(window.RECIPE_DEMO?.signedOut ? null : USER)); return () => {}; },
    async signIn() { authCallback(USER); },
    async signOut() { authCallback(null); },
    watchCollection([, , name], cb) { return watch(name, () => cb(Object.values(copy(db[name])), meta)); },
    watchDoc([, , , name], cb) { return watch(`settings/${name}`, () => cb(db.settings[name] ? copy(db.settings[name]) : null, meta)); },
    async set([, , group, id], data, { merge: merging = false } = {}) {
        if (window.__failWrites) throw new Error('permission-denied');
        if (!merging || !db[group][id]) db[group][id] = {};
        merge(db[group][id], data);
        notify(group === 'settings' ? `settings/${id}` : group);
    },
    async update([, , group, id], data) {
        if (window.__failWrites) throw new Error('permission-denied');
        if (!db[group][id]) return;
        merge(db[group][id], data);
        notify(group);
    },
    async remove([, , group, id]) { delete db[group][id]; notify(group); },
    removeField: () => REMOVE,
};
