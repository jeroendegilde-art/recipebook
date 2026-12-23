// Single source of truth for recipes, collections and settings.
// Screens read `state` and listen with on(). They only write through the
// functions below. The data format is the same as v1 and v2. Added by v3, and
// ignored by the older versions:
//   recipes/{id}.cooked        ['2026-12-23', ...]   the days you made it
//   settings/shopping.meals    the week menu
//   settings/shopping.aisles   { [product key]: aisle }   where you moved an item

import { backend, loadBackend } from './backend.js';
import { parseItem, mergeAmounts, productKey } from './shopping.js';

export const state = {
    user: null,
    authReady: false,
    recipes: [],
    folders: [],
    settings: { apiKey: '', model: '', nookUrl: '', nookToken: '' },
    // prices: what you typed, { [product key]: { ah, jumbo, updatedAt } }
    // picks: the product you chose per store, { [product key]: { ah: { l, n, s, p }, jumbo: {...} } }
    // terms: the Dutch store name of a product, { [product key]: 'knoflook' }
    shopping: { items: [], prices: {}, picks: {}, terms: {}, aisles: {} },
    meals: [],          // the week menu: [{ id, date: 'YYYY-MM-DD', recipeId, factor, shopped, listed }]
    sync: 'connecting', // 'connecting' | 'saving' | 'synced' | 'offline' | 'error'
    settingsReady: false, // true once the settings have arrived: before that, empty means "not known yet"
    loaded: false,      // true once recipes have arrived from cache or cloud
};

// Fallback while the model list has not been fetched yet or no choice was made.
export const DEFAULT_MODEL = 'claude-sonnet-5-5';

const listeners = new Map();
let unsubscribers = [];

export function on(topic, fn) {
    if (!listeners.has(topic)) listeners.set(topic, new Set());
    listeners.get(topic).add(fn);
    return () => listeners.get(topic)?.delete(fn);
}

function emit(topic, payload) {
    listeners.get(topic)?.forEach(fn => {
        try { fn(payload); } catch (error) { console.error(`Error in listener for "${topic}"`, error); }
    });
}

// --- Normalization: whatever is in the database, the app gets a complete recipe. ---

const asText = value => (typeof value === 'string' ? value : value == null ? '' : String(value));
const asLines = value => (Array.isArray(value) ? value.map(asText).map(s => s.trim()).filter(Boolean) : []);

const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value);

// In the local copy your own photo is left out (see writeCache). Such a recipe
// carries this mark until the cloud version arrives. It is never stored.
const NO_PHOTO = 'photoStripped';

export function normalizeRecipe(raw) {
    const recipe = {
        ...raw,
        id: asText(raw.id),
        title: asText(raw.title).trim() || 'Untitled recipe',
        servings: asText(raw.servings),
        ingredients: asLines(raw.ingredients),
        instructions: asLines(raw.instructions),
        notes: asText(raw.notes),
        source: asText(raw.source),
        image: asText(raw.image),
        folderId: asText(raw.folderId),
        favorite: raw.favorite === true,
        createdAt: asText(raw.createdAt),
        cooked: [...new Set(asLines(raw.cooked).filter(isDate))].sort(),
    };
    if (recipe.image) delete recipe[NO_PHOTO];
    return recipe;
}

/** What goes to the cloud: without the mark, and without claiming there is no photo. */
function storable(recipe) {
    if (!recipe[NO_PHOTO]) return recipe;
    const { [NO_PHOTO]: mark, image, ...rest } = recipe;
    return rest;
}

function normalizeFolder(raw) {
    return { ...raw, id: asText(raw.id), name: asText(raw.name).trim() || 'Untitled', createdAt: asText(raw.createdAt) };
}

function sortRecipes(list) {
    return list.sort((a, b) => (a.createdAt < b.createdAt ? 1 : a.createdAt > b.createdAt ? -1 : 0));
}

function sortFolders(list) {
    return list.sort((a, b) => {
        const ao = typeof a.order === 'number' ? a.order : Infinity;
        const bo = typeof b.order === 'number' ? b.order : Infinity;
        if (ao !== bo) return ao - bo;
        return a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0;
    });
}

// --- Local copy, so the app shows something right away and stays readable offline. ---

const cacheKey = uid => `rb3:cache:${uid}`;

function readCache(uid) {
    try { return JSON.parse(localStorage.getItem(cacheKey(uid)) || 'null'); } catch { return null; }
}

function writeCache() {
    if (!state.user) return;
    try {
        localStorage.setItem(cacheKey(state.user.uid), JSON.stringify({
            // Your own photos are inside the recipe and large. Firestore keeps those.
            recipes: state.recipes.map(r => (r.image.startsWith('data:') ? { ...r, image: '', [NO_PHOTO]: true } : r)),
            folders: state.folders,
        }));
    } catch { /* storage full or blocked: the app carries on without a cache */ }
}

// --- Shopping list. One document: the items you need now, and the prices you
// entered before. Prices outlive the items, so next week's milk is already priced. ---

function normalizeItem(raw) {
    const amount = asText(raw.amount).trim();
    const name = asText(raw.name).trim();
    return {
        id: asText(raw.id),
        amount,
        name,
        text: [amount, name].filter(Boolean).join(' '),
        key: productKey(name),
        count: Number.isInteger(raw.count) && raw.count > 0 ? raw.count : 0, // 0: the app works it out
        checked: raw.checked === true,
        recipeTitle: asText(raw.recipeTitle),
        order: typeof raw.order === 'number' ? raw.order : 0,
    };
}

function normalizeShopping(data) {
    const items = Object.entries(data?.items && typeof data.items === 'object' ? data.items : {})
        .filter(([, raw]) => raw && typeof raw === 'object')
        .map(([id, raw]) => normalizeItem({ ...raw, id }))
        .filter(item => item.name)
        .sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));

    const prices = {};
    for (const [key, raw] of Object.entries(data?.prices && typeof data.prices === 'object' ? data.prices : {})) {
        if (!raw || typeof raw !== 'object') continue;
        const entry = {};
        for (const [field, value] of Object.entries(raw)) {
            if (field === 'updatedAt') entry.updatedAt = asText(value);
            else if (typeof value === 'number' && value > 0) entry[field] = value;
        }
        if (Object.keys(entry).some(field => field !== 'updatedAt')) prices[key] = entry;
    }

    const picks = {};
    for (const [key, raw] of Object.entries(data?.picks && typeof data.picks === 'object' ? data.picks : {})) {
        if (!raw || typeof raw !== 'object') continue;
        const entry = {};
        for (const [storeId, pick] of Object.entries(raw)) {
            if (!pick || typeof pick.l !== 'string' || !pick.l || !(pick.p > 0)) continue;
            entry[storeId] = { l: pick.l, n: asText(pick.n), s: asText(pick.s), p: pick.p };
        }
        if (Object.keys(entry).length) picks[key] = entry;
    }

    const terms = {};
    for (const [key, value] of Object.entries(data?.terms && typeof data.terms === 'object' ? data.terms : {})) {
        if (typeof value === 'string' && value.trim()) terms[key] = value.trim();
    }
    const aisles = {};
    for (const [key, value] of Object.entries(data?.aisles && typeof data.aisles === 'object' ? data.aisles : {})) {
        if (typeof value === 'string' && value) aisles[key] = value;
    }
    return { items, prices, picks, terms, aisles };
}

const shoppingCacheKey = uid => `rb3:shopping:${uid}`;

function readShoppingCache(uid) {
    try { return JSON.parse(localStorage.getItem(shoppingCacheKey(uid)) || 'null'); } catch { return null; }
}

function shoppingChanged() {
    if (state.user) {
        try {
            const items = Object.fromEntries(state.shopping.items.map(item => [item.id, item]));
            localStorage.setItem(shoppingCacheKey(state.user.uid), JSON.stringify({
                items, prices: state.shopping.prices, picks: state.shopping.picks, terms: state.shopping.terms,
                aisles: state.shopping.aisles,
            }));
        } catch { /* no cache, the app carries on */ }
    }
    emit('shopping');
}

// --- The week menu. Lives in the document of the shopping list, which v2 already
// uses, so it needs no new access rules. v2 leaves fields it does not know alone. ---

const factorOf = raw => (typeof raw.factor === 'number' && raw.factor > 0 ? raw.factor : 1);
const shoppedFor = raw => (typeof raw.shopped === 'number' && raw.shopped > 0 ? raw.shopped : 0);

function normalizeMeals(data) {
    return Object.entries(data?.meals && typeof data.meals === 'object' ? data.meals : {})
        .filter(([, raw]) => raw && typeof raw === 'object' && isDate(asText(raw.date)) && raw.recipeId)
        .map(([id, raw]) => ({
            id,
            date: raw.date,
            recipeId: asText(raw.recipeId),
            factor: factorOf(raw),
            // For how much you already shopped: 0 is not yet. Cook more later, and
            // only the difference is still needed.
            shopped: shoppedFor(raw),
            listed: shoppedFor(raw) > 0 && shoppedFor(raw) >= factorOf(raw) - 1e-9,
            order: typeof raw.order === 'number' ? raw.order : 0,
        }))
        .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.order - b.order || (a.id < b.id ? -1 : 1)));
}

const planCacheKey = uid => `rb3:plan:${uid}`;

function readPlanCache(uid) {
    try { return JSON.parse(localStorage.getItem(planCacheKey(uid)) || 'null'); } catch { return null; }
}

function mealsChanged() {
    if (state.user) {
        try {
            localStorage.setItem(planCacheKey(state.user.uid), JSON.stringify({
                meals: Object.fromEntries(state.meals.map(meal => [meal.id, meal])),
            }));
        } catch { /* no cache, the app carries on */ }
    }
    emit('meals');
}

let lastMeta = null;
let writeFailed = false;

function refreshSync() {
    if (writeFailed) return;
    if (!navigator.onLine) setSync('offline');
    else if (!lastMeta || lastMeta.fromCache) setSync('connecting');
    else setSync(lastMeta.pending ? 'saving' : 'synced');
}

function setSync(value) {
    if (state.sync === value) return;
    state.sync = value;
    emit('sync', value);
}

// --- Signing in and listening ---

export async function init() {
    await loadBackend();
    backend.onAuth(user => {
        stopListening();
        state.user = user;
        state.authReady = true;

        if (!user) {
            state.recipes = [];
            state.folders = [];
            state.settings = { apiKey: '', model: '', nookUrl: '', nookToken: '' };
            state.shopping = normalizeShopping(null);
            state.meals = [];
            state.settingsReady = false;
            state.loaded = false;
            emit('auth', null);
            return;
        }

        const cached = readCache(user.uid);
        if (cached) {
            state.recipes = sortRecipes((cached.recipes || []).map(normalizeRecipe));
            state.folders = sortFolders((cached.folders || []).map(normalizeFolder));
            state.loaded = true;
        }
        state.shopping = normalizeShopping(readShoppingCache(user.uid));
        state.meals = normalizeMeals(readPlanCache(user.uid));
        emit('auth', user);
        startListening(user.uid);
    });

    window.addEventListener('online', () => { if (state.sync === 'offline') setSync('connecting'); refreshSync(); });
    window.addEventListener('offline', () => { if (!writeFailed) setSync('offline'); });

    // An app stays open for days. At midnight "today" is another day.
    let day = today();
    const checkDay = () => { if (today() !== day) { day = today(); emit('day'); } };
    document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') checkDay(); });
    setInterval(checkDay, 30000);
}

// Our own change comes back from the cloud a moment later. Redrawing for that
// would replace a button under the finger that is just pressing it.
// The order of fields says nothing, so compare them sorted.
const ordered = value => (Array.isArray(value) ? value.map(ordered)
    : value && typeof value === 'object' ? Object.fromEntries(Object.keys(value).sort().map(key => [key, ordered(value[key])])) : value);
const same = (a, b) => JSON.stringify(ordered(a)) === JSON.stringify(ordered(b));
const sameRecipes = (a, b) => a.length === b.length && a.every((recipe, i) => same(recipe, b[i]));

// Until the server has answered, a snapshot from the device can be incomplete:
// empty, or only the change you just made. Then it adds to what we have and
// takes nothing away. v2 took it literally and lost its offline copy.
function mergeById(known, docs) {
    const all = new Map(known.map(item => [item.id, item]));
    for (const doc of docs) all.set(doc.id, { ...all.get(doc.id), ...doc });
    return [...all.values()];
}

function mergeMaps(known, fresh) {
    const out = { ...known };
    for (const [key, value] of Object.entries(fresh || {})) {
        out[key] = value && typeof value === 'object' && !Array.isArray(value) && out[key] && typeof out[key] === 'object' ? { ...out[key], ...value } : value;
    }
    return out;
}

function startListening(uid) {
    const answered = { recipes: false, folders: false, shopping: false };
    // First answer from the server? Then always compare, also when Firestore says nothing changed.
    const complete = (name, meta) => {
        const first = !meta.fromCache && !answered[name];
        if (first) answered[name] = true;
        return { first, partial: !answered[name] };
    };
    setSync(navigator.onLine ? 'connecting' : 'offline');
    const failed = error => { console.error('Sync error', error); writeFailed = true; setSync('error'); };

    unsubscribers = [
        backend.watchCollection(['users', uid, 'recipes'], (docs, meta) => {
            lastMeta = meta;
            const { first, partial } = complete('recipes', meta);
            const unknown = partial && docs.length === 0;
            if (!unknown && (first || meta.changed || !state.loaded || docs.length !== state.recipes.length)) {
                const known = docs.filter(d => d && d.id);
                const recipes = sortRecipes((partial ? mergeById(state.recipes, known) : known).map(normalizeRecipe));
                if (!state.loaded || !sameRecipes(recipes, state.recipes)) {
                    state.recipes = recipes;
                    state.loaded = true;
                    writeCache();
                    emit('recipes');
                }
            }
            refreshSync();
        }, failed),

        backend.watchCollection(['users', uid, 'folders'], (docs, meta) => {
            const { first, partial } = complete('folders', meta);
            if (partial && docs.length === 0) return;
            if (!first && !meta.changed && docs.length === state.folders.length) return;
            const known = docs.filter(d => d && d.id);
            const folders = sortFolders((partial ? mergeById(state.folders, known) : known).map(normalizeFolder));
            if (folders.length === state.folders.length && folders.every((f, i) => same(f, state.folders[i]))) return;
            state.folders = folders;
            writeCache();
            emit('folders');
        }, failed),

        // v1 keeps all settings in a single document with this name.
        backend.watchDoc(['users', uid, 'settings', 'apiKey'], (data, meta) => {
            if (!data && meta.fromCache) return;
            // From the device it can be one field you just saved, not all of them.
            const value = (field, own) => (meta.fromCache && !(field in data) ? state.settings[own] : asText(data?.[field]));
            state.settings = {
                apiKey: value('claudeApiKey', 'apiKey'),
                model: value('model', 'model'),
                nookUrl: value('nookUrl', 'nookUrl'),
                nookToken: value('nookToken', 'nookToken'),
            };
            state.settingsReady = true;
            emit('settings');
        }, error => console.error('Loading settings failed', error)),

        // Next to the settings document, so it falls under the same access rules.
        backend.watchDoc(['users', uid, 'settings', 'shopping'], (data, meta) => {
            if (!data && meta.fromCache) return;
            const { partial } = complete('shopping', meta);
            const byId = list => Object.fromEntries(list.map(item => [item.id, item]));
            const all = !partial ? data : {
                items: mergeMaps(byId(state.shopping.items), data.items),
                meals: mergeMaps(byId(state.meals), data.meals),
                ...Object.fromEntries(['prices', 'picks', 'terms', 'aisles'].map(field => [field, mergeMaps(state.shopping[field], data[field])])),
            };
            const shopping = normalizeShopping(all);
            const meals = normalizeMeals(all);
            if (!same(shopping, state.shopping)) { state.shopping = shopping; shoppingChanged(); }
            if (!same(meals, state.meals)) { state.meals = meals; mealsChanged(); }
        }, error => console.error('Loading the shopping list failed', error)),
    ];
}

function stopListening() {
    unsubscribers.forEach(stop => { try { stop(); } catch { /* already stopped */ } });
    unsubscribers = [];
    lastMeta = null;
    writeFailed = false;
}

export const signIn = () => backend.signIn();
export async function signOut() {
    const uid = state.user?.uid;
    await backend.signOut();
    for (const key of [cacheKey(uid), shoppingCacheKey(uid), planCacheKey(uid)]) {
        try { localStorage.removeItem(key); } catch { /* nothing to remove */ }
    }
}

// --- Writing. First locally (visible right away), then to the cloud. ---

function newId() {
    return Date.now().toString(36) + Math.random().toString(36).slice(2, 10);
}

function withoutUndefined(object) {
    return Object.fromEntries(Object.entries(object).filter(([, value]) => value !== undefined));
}

async function write(path, data, { existing = false, ...options } = {}) {
    if (!state.user) throw new Error('Not signed in');
    try {
        if (existing) await backend.update(path, withoutUndefined(data));
        else await backend.set(path, withoutUndefined(data), options);
    } catch (error) {
        console.error('Saving failed', error);
        writeFailed = true;
        setSync('error');
        setTimeout(() => { writeFailed = false; refreshSync(); }, 15000);
        emit('write-error', error);
        throw error;
    }
}

/** Settles when the write fails, succeeds, or is evidently waiting for a connection. */
const queued = promise => Promise.race([promise, new Promise(resolve => setTimeout(resolve, navigator.onLine ? 8000 : 300))]);

const recipePath = id => ['users', state.user.uid, 'recipes', id];
const folderPath = id => ['users', state.user.uid, 'folders', id];

export function getRecipe(id) {
    return state.recipes.find(r => r.id === id) || null;
}

export function getFolder(id) {
    return state.folders.find(f => f.id === id) || null;
}

export function addRecipe(data) {
    const recipe = normalizeRecipe({ ...storable(data), id: newId(), createdAt: new Date().toISOString() });
    state.recipes = sortRecipes([recipe, ...state.recipes]);
    writeCache();
    emit('recipes');
    write(recipePath(recipe.id), recipe).catch(() => {});
    return recipe;
}

/** Changes only the given fields. Other fields in the cloud stay as they are. */
export function updateRecipe(id, patch) {
    const current = getRecipe(id);
    if (!current) return null;
    const changes = { ...patch, updatedAt: new Date().toISOString() };
    const updated = normalizeRecipe({ ...current, ...changes });
    if ('image' in patch) delete updated[NO_PHOTO];
    state.recipes = state.recipes.map(r => (r.id === id ? updated : r));
    writeCache();
    emit('recipes');
    write(recipePath(id), { ...changes, id }, { existing: true }).catch(() => {});
    return updated;
}

/** Deletes and returns a function that undoes it. */
export function deleteRecipe(id) {
    const removed = getRecipe(id);
    if (!removed) return null;
    state.recipes = state.recipes.filter(r => r.id !== id);
    writeCache();
    emit('recipes');
    backend.remove(recipePath(id)).catch(error => { console.error(error); emit('write-error', error); });

    return function undo() {
        state.recipes = sortRecipes([removed, ...state.recipes.filter(r => r.id !== id)]);
        writeCache();
        emit('recipes');
        write(recipePath(id), storable(removed)).catch(() => {});
    };
}

/** Adds recipes from a backup. Existing recipes (same id) are left untouched. */
export async function importRecipes(list) {
    const existing = new Set(state.recipes.map(r => r.id));
    const incoming = list
        .filter(item => item && typeof item === 'object' && (item.title || item.ingredients))
        .map(item => normalizeRecipe({
            ...storable(item),
            id: asText(item.id) || newId(),
            createdAt: asText(item.createdAt) || new Date().toISOString(),
        }))
        .filter(recipe => !existing.has(recipe.id));

    // Firestore only confirms a write once the server has it. Offline that never
    // comes, but the write is safely queued, so do not wait for it forever.
    if (incoming.length > 0) {
        state.recipes = sortRecipes([...incoming, ...state.recipes]);
        writeCache();
        emit('recipes');
    }
    await queued(Promise.all(incoming.map(recipe => write(recipePath(recipe.id), recipe))));
    return { added: incoming.length, skipped: list.length - incoming.length };
}

export function addFolder(name) {
    const folder = { id: newId(), name: name.trim(), createdAt: new Date().toISOString(), order: state.folders.length };
    state.folders = [...state.folders, folder];
    writeCache();
    emit('folders');
    write(folderPath(folder.id), folder).catch(() => {});
    return folder;
}

export function renameFolder(id, name) {
    const changes = { name: name.trim(), updatedAt: new Date().toISOString() };
    state.folders = state.folders.map(f => (f.id === id ? { ...f, ...changes } : f));
    writeCache();
    emit('folders');
    write(folderPath(id), { ...changes, id }, { existing: true }).catch(() => {});
}

/** Deletes the collection. The recipes in it remain, without a collection. */
export function deleteFolder(id) {
    state.recipes.filter(r => r.folderId === id).forEach(r => updateRecipe(r.id, { folderId: '' }));
    state.folders = state.folders.filter(f => f.id !== id);
    writeCache();
    emit('folders');
    backend.remove(folderPath(id)).catch(error => { console.error(error); emit('write-error', error); });
}

export function moveFolder(id, direction) {
    const index = state.folders.findIndex(f => f.id === id);
    const target = index + direction;
    if (index < 0 || target < 0 || target >= state.folders.length) return;
    const next = state.folders.slice();
    [next[index], next[target]] = [next[target], next[index]];
    state.folders = next.map((folder, order) => ({ ...folder, order }));
    writeCache();
    emit('folders');
    state.folders.forEach(folder => {
        write(folderPath(folder.id), { id: folder.id, order: folder.order }, { existing: true }).catch(() => {});
    });
}

// --- Shopping list ---

const shoppingPath = () => ['users', state.user.uid, 'settings', 'shopping'];

function storedItem(item) {
    const { id, amount, name, count, checked, recipeTitle, order } = item;
    return { id, amount, name, count, checked, recipeTitle, order };
}

// Firestore takes an empty map literally, also when merging: it would replace
// the whole list. So never write one.
function writeItems(items) {
    if (items.length === 0) return;
    const data = Object.fromEntries(items.map(item => [item.id, storedItem(item)]));
    write(shoppingPath(), { items: data }, { merge: true }).catch(() => {});
}

export function getShoppingItem(id) {
    return state.shopping.items.find(item => item.id === id) || null;
}

/**
 * Add lines to the list. entries: [{ text, recipeTitle }].
 * A product that is already on the list (and not yet in the cart) gets the
 * extra amount instead of a second row.
 */
export function addShoppingItems(entries) {
    const items = state.shopping.items.slice();
    const changed = new Map();
    let added = 0;
    let merged = 0;
    let order = Date.now();

    for (const entry of entries) {
        const parsed = parseItem(entry.text);
        if (!parsed.name || !parsed.key) continue;
        const index = items.findIndex(item => !item.checked && item.key === parsed.key);
        if (index >= 0) {
            const next = normalizeItem({ ...items[index], amount: mergeAmounts(items[index].amount, parsed.amount) });
            items[index] = next;
            changed.set(next.id, next);
            merged += 1;
        } else {
            const item = normalizeItem({
                id: newId(), amount: parsed.amount, name: parsed.name,
                count: 0, checked: false, recipeTitle: entry.recipeTitle || '', order: order++,
            });
            items.push(item);
            changed.set(item.id, item);
            added += 1;
        }
    }

    if (changed.size > 0) {
        state.shopping = { ...state.shopping, items };
        shoppingChanged();
        writeItems([...changed.values()]);
    }
    return { added, merged };
}

export function updateShoppingItem(id, patch) {
    const current = getShoppingItem(id);
    if (!current) return null;
    const updated = normalizeItem({ ...current, ...patch, id });
    if (!updated.name) return null;
    state.shopping = { ...state.shopping, items: state.shopping.items.map(item => (item.id === id ? updated : item)) };
    shoppingChanged();
    writeItems([updated]);
    return updated;
}

/** Removes items and returns a function that puts them back. */
export function removeShoppingItems(ids) {
    const gone = new Set(ids);
    const removed = state.shopping.items.filter(item => gone.has(item.id));
    if (removed.length === 0) return () => {};
    state.shopping = { ...state.shopping, items: state.shopping.items.filter(item => !gone.has(item.id)) };
    shoppingChanged();
    const fields = Object.fromEntries(removed.map(item => [item.id, backend.removeField()]));
    write(shoppingPath(), { items: fields }, { merge: true }).catch(() => {});

    return function undo() {
        const present = new Set(state.shopping.items.map(item => item.id));
        const back = removed.filter(item => !present.has(item.id));
        const items = [...state.shopping.items, ...back].sort((a, b) => a.order - b.order || (a.id < b.id ? -1 : 1));
        state.shopping = { ...state.shopping, items };
        shoppingChanged();
        writeItems(back);
    };
}

/**
 * Say what a product costs at a store. Per product and store there is one
 * answer: a product you picked from the store's range, a price you typed, or
 * neither (then the app matches by itself).
 * offers: [{ key, storeId, pick?: { l, n, s, p }, price?: number }]
 */
export function setOffers(offers) {
    const prices = { ...state.shopping.prices };
    const picks = { ...state.shopping.picks };
    const data = { prices: {}, picks: {} };
    const updatedAt = new Date().toISOString();

    for (const { key, storeId, pick, price } of offers) {
        if (!key) continue;
        const priceEntry = { ...prices[key], updatedAt };
        const pickEntry = { ...picks[key] };
        delete priceEntry[storeId];
        delete pickEntry[storeId];
        data.prices[key] = { ...data.prices[key], [storeId]: backend.removeField(), updatedAt };
        data.picks[key] = { ...data.picks[key], [storeId]: backend.removeField() };

        if (pick) {
            pickEntry[storeId] = { l: pick.l, n: pick.n, s: pick.s || '', p: pick.p };
            data.picks[key][storeId] = pickEntry[storeId];
        } else if (price > 0) {
            priceEntry[storeId] = price;
            data.prices[key][storeId] = price;
        }

        if (Object.keys(priceEntry).length > 1) prices[key] = priceEntry; else delete prices[key];
        if (Object.keys(pickEntry).length > 0) picks[key] = pickEntry; else delete picks[key];
    }

    if (Object.keys(data.prices).length === 0) return;
    state.shopping = { ...state.shopping, prices, picks };
    shoppingChanged();
    write(shoppingPath(), data, { merge: true }).catch(() => {});
}

/** Remember what a product is called in a Dutch store. terms: { [product key]: 'knoflook' } */
export function setTerms(terms) {
    const entries = Object.entries(terms).filter(([key, value]) => key && typeof value === 'string' && value);
    if (entries.length === 0) return;
    const data = Object.fromEntries(entries);
    state.shopping = { ...state.shopping, terms: { ...state.shopping.terms, ...data } };
    shoppingChanged();
    write(shoppingPath(), { terms: data }, { merge: true }).catch(() => {});
}

/** Move a product to another aisle. Remembered for next time. */
export function setAisle(key, aisle) {
    if (!key) return;
    state.shopping = { ...state.shopping, aisles: { ...state.shopping.aisles, [key]: aisle } };
    shoppingChanged();
    write(shoppingPath(), { aisles: { [key]: aisle } }, { merge: true }).catch(() => {});
}

// --- The days you cooked something ---

export function today(offset = 0) {
    const date = new Date();
    date.setDate(date.getDate() + offset);
    return dateKey(date);
}

/** Local calendar day. Not toISOString: that is yesterday, late in the evening. */
export function dateKey(date) {
    return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

/** Note that you made it today. Returns a function that undoes it. */
export function markCooked(id, note = '') {
    const recipe = getRecipe(id);
    if (!recipe) return () => {};
    const before = { cooked: recipe.cooked, notes: recipe.notes };
    const patch = { cooked: [...new Set([...recipe.cooked, today()])].sort() };
    if (note.trim()) {
        const when = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
        patch.notes = [recipe.notes.trim(), `${when}: ${note.trim()}`].filter(Boolean).join('\n');
    }
    updateRecipe(id, patch);
    return () => updateRecipe(id, note.trim() ? before : { cooked: before.cooked });
}

// --- The week menu ---

function writeMeals(meals) {
    if (meals.length === 0) return;
    const data = Object.fromEntries(meals.map(({ id, listed, ...meal }) => [id, meal]));
    write(shoppingPath(), { meals: data }, { merge: true }).catch(() => {});
}

function setMeals(meals) {
    state.meals = normalizeMeals({ meals: Object.fromEntries(meals.map(meal => [meal.id, meal])) });
    mealsChanged();
}

/** entries: [{ date, recipeId, factor? }]. Returns a function that undoes it. */
export function addMeals(entries) {
    let order = Date.now();
    const fresh = entries.map(entry => ({
        id: newId(), date: entry.date, recipeId: entry.recipeId, factor: entry.factor || 1, shopped: 0, order: order++,
    }));
    setMeals([...state.meals, ...fresh]);
    writeMeals(fresh);
    // What is long past only makes the document grow.
    const old = state.meals.filter(meal => meal.date < today(-60)).map(meal => meal.id);
    if (old.length) removeMeals(old);
    return () => removeMeals(fresh.map(meal => meal.id));
}

/** patch: the fields to change, or a function that gives them per meal. */
export function updateMeals(ids, patch) {
    const wanted = new Set(ids);
    const changed = state.meals.filter(meal => wanted.has(meal.id))
        .map(meal => ({ ...meal, ...(typeof patch === 'function' ? patch(meal) : patch) }));
    if (changed.length === 0) return;
    setMeals([...state.meals.filter(meal => !wanted.has(meal.id)), ...changed]);
    writeMeals(changed);
}

export function removeMeals(ids) {
    const gone = new Set(ids);
    const removed = state.meals.filter(meal => gone.has(meal.id));
    if (removed.length === 0) return () => {};
    setMeals(state.meals.filter(meal => !gone.has(meal.id)));
    write(shoppingPath(), { meals: Object.fromEntries(removed.map(meal => [meal.id, backend.removeField()])) }, { merge: true }).catch(() => {});
    return () => { setMeals([...state.meals.filter(meal => !gone.has(meal.id)), ...removed]); writeMeals(removed); };
}

/** Settles once the settings are known, or after `patience` ms without an answer. */
export function settingsReady(patience = 4000) {
    if (state.settingsReady) return Promise.resolve();
    return new Promise(resolve => {
        const stop = on('settings', done);
        const timer = setTimeout(done, patience);
        function done() { stop(); clearTimeout(timer); resolve(); }
    });
}

export async function saveSettings(patch) {
    state.settings = { ...state.settings, ...patch };
    emit('settings');
    const data = { updatedAt: new Date().toISOString() };
    if ('apiKey' in patch) data.claudeApiKey = patch.apiKey;
    if ('model' in patch) data.model = patch.model;
    if ('nookUrl' in patch) data.nookUrl = patch.nookUrl;
    if ('nookToken' in patch) data.nookToken = patch.nookToken;
    await queued(write(['users', state.user.uid, 'settings', 'apiKey'], data, { merge: true }));
}

export function currentModel() {
    return state.settings.model || DEFAULT_MODEL;
}
