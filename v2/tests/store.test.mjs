// The store against a fake backend: what happens to the local copy while the
// server has not answered yet.
import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';

const watchers = {};
const writes = [];
let signInAs;
globalThis.fakeBackend = {
    onAuth(cb) { signInAs = cb; },
    watchCollection(path, cb) { watchers[path.at(-1)] = cb; return () => {}; },
    watchDoc(path, cb) { watchers[path.at(-1)] = cb; return () => {}; },
    set: (path, data) => { writes.push(['set', path.at(-1), data]); return Promise.resolve(); },
    update: (path, data) => { writes.push(['update', path.at(-1), data]); return Promise.resolve(); },
    remove: () => Promise.resolve(),
    removeField: () => null,
};

// firebase.js loads the SDK from a URL, which Node cannot do.
registerHooks({
    resolve(specifier, context, next) {
        if (specifier !== './firebase.js') return next(specifier, context);
        return { url: 'data:text/javascript,export const backend = globalThis.fakeBackend;', shortCircuit: true };
    },
});

const storage = new Map();
globalThis.localStorage = {
    getItem: key => storage.get(key) ?? null,
    setItem: (key, value) => storage.set(key, value),
};
globalThis.window = { addEventListener() {} };
Object.defineProperty(globalThis, 'navigator', { value: { onLine: true }, configurable: true });

const store = await import('../js/store.js');
const { state } = store;
store.init();

const CACHE = { fromCache: true, changed: true };
const SERVER = { fromCache: false, changed: true };
const SERVER_SAME = { fromCache: false, changed: false };
const saved = key => JSON.parse(storage.get(`rb2:${key}:u1`));
const ids = list => list.map(entry => entry.id).sort();

function start() {
    storage.clear();
    storage.set('rb2:cache:u1', JSON.stringify({
        recipes: [{ id: 'a', title: 'Soup', ingredients: ['1 onion'] }, { id: 'b', title: 'Bread' }],
        folders: [{ id: 'f', name: 'Dinner' }],
    }));
    storage.set('rb2:shopping:u1', JSON.stringify({
        items: { i: { id: 'i', name: 'milk', amount: '1 l' } },
        prices: { milk: { ah: 1.2 } }, picks: {}, terms: { onion: 'ui' },
    }));
    signInAs(null);
    signInAs({ uid: 'u1' });
}

test('an empty snapshot from cache leaves everything in place, also after a reload', () => {
    start();
    for (let round = 0; round < 2; round += 1) {
        watchers.recipes([], CACHE);
        watchers.folders([], CACHE);
        watchers.apiKey(null, CACHE);
        watchers.shopping(null, CACHE);
        assert.deepEqual(ids(state.recipes), ['a', 'b']);
        assert.deepEqual(ids(state.folders), ['f']);
        assert.deepEqual(ids(state.shopping.items), ['i']);
        assert.deepEqual(ids(saved('cache').recipes), ['a', 'b']);
        assert.deepEqual(ids(saved('cache').folders), ['f']);
        assert.deepEqual(Object.keys(saved('shopping').items), ['i']);
        assert.equal(state.sync, 'connecting');
        signInAs(null);
        signInAs({ uid: 'u1' });
    }
});

test('a partial snapshot from cache is merged by id', () => {
    start();
    watchers.recipes([{ id: 'a', favorite: true }, { id: 'c', title: 'New' }], CACHE);
    watchers.folders([{ id: 'f', order: 0 }], CACHE);
    watchers.shopping({ items: { j: { name: 'eggs' }, i: { checked: true } }, prices: { milk: { jumbo: 1.1 } } }, CACHE);

    assert.deepEqual(ids(state.recipes), ['a', 'b', 'c']);
    const soup = store.getRecipe('a');
    assert.equal(soup.title, 'Soup');
    assert.deepEqual(soup.ingredients, ['1 onion']);
    assert.equal(soup.favorite, true);
    assert.equal(store.getFolder('f').name, 'Dinner');
    assert.deepEqual(ids(state.shopping.items), ['i', 'j']);
    assert.equal(store.getShoppingItem('i').name, 'milk');
    assert.equal(store.getShoppingItem('i').checked, true);
    assert.deepEqual(state.shopping.prices.milk, { ah: 1.2, jumbo: 1.1 });
    assert.deepEqual(state.shopping.terms, { onion: 'ui' });
});

test('settings from cache only change the fields they contain', () => {
    start();
    store.saveSettings({ apiKey: 'key', model: 'm' });
    watchers.apiKey({ model: 'other' }, CACHE);
    assert.equal(state.settings.apiKey, 'key');
    assert.equal(state.settings.model, 'other');
    watchers.apiKey({ model: 'other' }, SERVER_SAME);
    assert.equal(state.settings.apiKey, '');
});

test('the server answer replaces, also when it is empty and equal to the cached snapshot', () => {
    start();
    watchers.recipes([], CACHE);
    watchers.folders([], CACHE);
    watchers.shopping(null, CACHE);
    watchers.recipes([], SERVER_SAME);
    watchers.folders([], SERVER_SAME);
    watchers.shopping(null, SERVER_SAME);
    assert.deepEqual(state.recipes, []);
    assert.deepEqual(state.folders, []);
    assert.deepEqual(state.shopping.items, []);
    assert.deepEqual(saved('cache').recipes, []);
    assert.equal(state.sync, 'synced');
});

test('after the server answered, a snapshot from cache is complete', () => {
    start();
    watchers.recipes([{ id: 'a', title: 'Soup' }], SERVER);
    assert.deepEqual(ids(state.recipes), ['a']);
    watchers.recipes([], CACHE);
    assert.deepEqual(state.recipes, []);
});

test('another account does not inherit recipes', () => {
    start();
    signInAs({ uid: 'u2' });
    watchers.recipes([{ id: 'z', title: 'Mine' }], CACHE);
    assert.deepEqual(ids(state.recipes), ['z']);
});

test('changing a recipe or collection never creates the document', () => {
    start();
    store.addFolder('Lunch');
    writes.length = 0;
    store.updateRecipe('a', { favorite: true, notes: undefined });
    store.renameFolder('f', 'Supper');
    store.moveFolder('f', 1);
    assert.deepEqual(writes.map(([kind]) => kind), ['update', 'update', 'update', 'update']);
    assert.equal('notes' in writes[0][2], false);

    writes.length = 0;
    const undo = store.deleteRecipe('a');
    undo();
    assert.deepEqual(writes.map(([kind, id]) => [kind, id]), [['set', 'a']]);
});
