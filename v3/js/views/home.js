// The recipe book: what to eat tonight, and everything you have. Built once
// and updated after that, so the search field, scroll position and filter stay
// put while you open recipes.

import { h, icon, replaceChildren, plural } from '../dom.js';
import { state, on, today } from '../store.js';
import { go, paths } from '../router.js';
import { normalize, parseServings, withServings } from '../quantity.js';
import { matchesQuery, queryRank } from '../pantry.js';
import { clockMinutes, formatDuration } from '../steps.js';
import { lastCooked, ago, suggest } from '../plan.js';
import { listState, saveListState, setFactor } from '../viewstate.js';
import { cover, paint } from './cover.js';

const SYNC_TEXT = {
    connecting: 'Connecting… You can already use everything.',
    saving: 'Saving…',
    synced: 'Everything is saved',
    offline: 'Offline. You can keep going; changes are sent once you are back online.',
    error: 'Saving is not working right now. Recent changes may only be on this device.',
};

const FILTERS = {
    all: { label: 'All', test: () => true },
    favorites: { label: 'Favorites', test: r => r.favorite, empty: 'No favorites yet. Tap the star on a recipe.' },
    quick: { label: 'Under 30 min', test: r => clockMinutes(r) > 0 && clockMinutes(r) <= 30, empty: 'No recipe has timed steps that stay under 30 minutes.' },
    untried: { label: 'Never made', test: r => r.cooked.length === 0, empty: 'You have made everything in here at least once.' },
};

const SORTS = {
    recent: ['Newest first', null],
    az: ['A to Z', (a, b) => normalize(a.title).localeCompare(normalize(b.title))],
    forgotten: ['Longest ago', (a, b) => (lastCooked(a) || '0').localeCompare(lastCooked(b) || '0')],
    most: ['Made most', (a, b) => b.cooked.length - a.cooked.length],
};

const openLink = path => ({
    href: `#/${path}`,
    onclick: e => {
        if (e.metaKey || e.ctrlKey || e.shiftKey) return; // opening in a new tab is fine
        e.preventDefault();
        go(path);
    },
});

export function mountHome(container) {
    const searchInput = h('input', {
        id: 'search', class: 'search-input', type: 'search', autocomplete: 'off', enterkeyhint: 'search',
        'aria-label': 'Search recipes', placeholder: 'Search a dish or ingredient', value: listState.query,
        oninput: e => { listState.query = e.target.value; saveListState(); renderList(); },
        onkeydown: e => { if (e.key === 'Enter') searchInput.blur(); },
    });
    const chips = h('div', { class: 'chips', role: 'group', 'aria-label': 'Filter' });
    const count = h('p', { class: 'list-count', 'aria-live': 'polite' });
    const sortSelect = h('select', {
        class: 'sort-select', 'aria-label': 'Sort order',
        onchange: e => { listState.sort = e.target.value; saveListState(); renderList(); },
    }, Object.entries(SORTS).map(([value, [label]]) => h('option', { value }, label)));
    if (!SORTS[listState.sort]) listState.sort = 'recent';
    sortSelect.value = listState.sort;

    const tonight = h('section', { class: 'hero hero-home', hidden: true, 'aria-label': 'Tonight' });
    const grid = h('ul', { class: 'grid' });
    const empty = h('div', { class: 'empty', hidden: true });
    const syncLine = h('p', { class: 'sync-line' });
    const tools = h('div', { class: 'tools' },
        h('label', { class: 'search' }, icon('search'), searchInput),
        chips,
    );
    const meta = h('div', { class: 'list-meta' }, count, h('label', { class: 'sort' }, sortSelect, icon('down')));

    replaceChildren(container,
        h('header', { class: 'home-head' },
            h('h1', { class: 'home-title' }, 'Recipe Book'),
            h('a', { class: 'icon-btn', 'aria-label': 'Settings', ...openLink(paths.settings) }, icon('settings')),
        ),
        tonight, tools, meta, grid, empty, syncLine,
    );

    // --- Tonight ---

    function renderTonight() {
        const now = today();
        const planned = state.meals.filter(meal => meal.date === now)
            .map(meal => state.recipes.find(r => r.id === meal.recipeId)).filter(Boolean);
        const factorFor = recipe => state.meals.find(meal => meal.date === now && meal.recipeId === recipe.id)?.factor;
        const open = planned.find(recipe => lastCooked(recipe) !== now);
        const idea = planned.length === 0 && state.recipes.length >= 3
            ? suggest(state.recipes, { today: now, seed: listState.shuffle || 0 }) : null;
        const recipe = open || planned[0] || idea;
        const searching = !!listState.query.trim() || listState.filter !== 'all';
        tonight.hidden = !recipe || searching;
        if (tonight.hidden) return;

        const isPlanned = planned.length > 0;
        const made = isPlanned && !open;
        const minutes = clockMinutes(recipe);
        const last = lastCooked(recipe);
        const base = parseServings(recipe.servings);
        const factor = isPlanned ? factorFor(recipe) || 1 : 1;
        const servings = base ? withServings(recipe.servings, Math.max(1, Math.round(base * factor))) : recipe.servings;
        const facts = [
            servings,
            minutes > 0 && `${formatDuration(minutes * 60)} on the clock`,
            last && !made && `last made ${ago(last, now)}`,
        ].filter(Boolean);

        paint(tonight, recipe);
        replaceChildren(tonight,
            h('a', { class: 'hero-art', tabindex: '-1', 'aria-hidden': 'true', ...openLink(paths.recipe(recipe.id)) },
                cover(recipe, { shared: true, eager: true })),
            h('div', { class: 'hero-text' },
                h('p', { class: 'hero-lead' }, made ? 'Made today. Enjoy.' : isPlanned ? 'On the menu today' : 'An idea for tonight'),
                h('h2', { class: 'hero-title' }, h('a', openLink(paths.recipe(recipe.id)), recipe.title)),
                facts.length > 0 && h('p', { class: 'hero-facts' }, facts.join(', ')),
                h('div', { class: 'hero-actions' },
                    !made && recipe.instructions.length > 0 && h('button', {
                        class: 'btn btn-ink btn-big', type: 'button',
                        onclick: () => {
                            if (isPlanned) setFactor(recipe, factorFor(recipe) || 1); // for as many people as planned
                            go(paths.recipe(recipe.id));
                            go(paths.cook(recipe.id));
                        },
                    }, icon('pot'), 'Cook this'),
                    !isPlanned && h('button', {
                        class: 'btn btn-ghost btn-big', type: 'button',
                        onclick: () => { listState.shuffle = (listState.shuffle || 0) + 1; saveListState(); renderTonight(); },
                    }, icon('shuffle'), 'Another'),
                    isPlanned && h('a', { class: 'btn btn-ghost btn-big', ...openLink(paths.week) }, 'See the week'),
                ),
            ),
        );
    }

    // --- Filter and list ---

    function setFilter(filter) {
        listState.filter = listState.filter === filter ? 'all' : filter;
        saveListState();
        render();
    }

    function renderChips() {
        // Collection deleted while it was selected: back to all.
        if (!FILTERS[listState.filter] && !state.folders.some(f => f.id === listState.filter)) listState.filter = 'all';
        const chip = (label, filter, number) => h('button', {
            class: `chip${listState.filter === filter ? ' is-selected' : ''}`, type: 'button', dataset: { filter },
            'aria-pressed': String(listState.filter === filter), onclick: () => setFilter(filter),
        }, label, h('span', { class: 'chip-count' }, number));
        const amount = test => state.recipes.filter(test).length;
        const scroll = chips.scrollLeft;
        replaceChildren(chips,
            chip(FILTERS.all.label, 'all', state.recipes.length),
            amount(FILTERS.favorites.test) > 0 && chip(FILTERS.favorites.label, 'favorites', amount(FILTERS.favorites.test)),
            state.folders.map(f => chip(f.name, f.id, amount(r => r.folderId === f.id))),
            ['quick', 'untried'].map(key => amount(FILTERS[key].test) > 0 && chip(FILTERS[key].label, key, amount(FILTERS[key].test))),
        );
        chips.scrollLeft = scroll;
        chips.hidden = state.recipes.length === 0;
    }

    function visibleRecipes() {
        const test = FILTERS[listState.filter]?.test || (r => r.folderId === listState.filter);
        let result = state.recipes.filter(test);
        const query = listState.query.trim();
        if (query) result = result.filter(r => matchesQuery(r, query));
        const compare = SORTS[listState.sort][1];
        if (compare) result = result.slice().sort(compare);
        // A word in the title is a better hit than one among the ingredients.
        if (query) result = result.slice().sort((a, b) => queryRank(b, query) - queryRank(a, query));
        return result;
    }

    // A card stays the same element as long as its recipe does: typing in the
    // search field then only reorders, and photos do not load again.
    const cards = new WeakMap();
    function card(recipe) {
        const look = `${listState.sort}|${today()}`;
        const known = cards.get(recipe);
        if (known?.look === look) return known.el;
        const el = buildCard(recipe);
        cards.set(recipe, { look, el });
        return el;
    }

    function buildCard(recipe) {
        const minutes = clockMinutes(recipe);
        const last = lastCooked(recipe);
        const facts = [
            minutes > 0 && `${formatDuration(minutes * 60)}+`,
            listState.sort === 'most' && recipe.cooked.length > 0 ? `made ${recipe.cooked.length}×`
                : listState.sort === 'forgotten' ? (last ? ago(last, today()) : 'never made') : recipe.servings,
        ].filter(Boolean).join(' · ');
        return h('li', null, h('a', { class: 'card', dataset: { id: recipe.id }, ...openLink(paths.recipe(recipe.id)) },
            h('span', { class: 'card-art' },
                cover(recipe, { shared: true }),
                recipe.favorite && h('span', { class: 'card-star', role: 'img', 'aria-label': 'Favorite' }, icon('star', { filled: true })),
            ),
            h('span', { class: 'card-title' }, recipe.title),
            facts && h('span', { class: 'card-facts' }, facts),
        ));
    }

    function renderEmpty(shown) {
        const query = listState.query.trim();
        empty.hidden = shown > 0;
        if (shown > 0) return;
        if (!state.loaded) {
            replaceChildren(empty, h('p', null, state.sync === 'offline'
                ? 'You are offline and there is no copy on this device yet. Your recipes appear once you are connected.' : 'Getting your recipes…'));
        } else if (state.recipes.length === 0) {
            replaceChildren(empty,
                h('p', { class: 'empty-title' }, 'Your first recipe goes here'),
                h('p', null, 'Paste a link, take a photo of a cookbook page, or type it in.'),
                h('button', { class: 'btn btn-primary btn-big', type: 'button', onclick: () => go(paths.add) }, 'Add a recipe'),
            );
        } else if (query) {
            const elsewhere = listState.filter !== 'all' && state.recipes.filter(r => matchesQuery(r, query)).length;
            replaceChildren(empty,
                h('p', { class: 'empty-title' }, `Nothing with “${query}”`),
                elsewhere ? h('button', { class: 'btn', type: 'button', onclick: () => setFilter('all') }, `Show ${plural(elsewhere, 'hit')} in all recipes`)
                    : h('button', {
                        class: 'btn', type: 'button',
                        onclick: () => { listState.query = ''; searchInput.value = ''; saveListState(); renderList(); },
                    }, 'Clear search'),
            );
        } else {
            replaceChildren(empty, h('p', null, FILTERS[listState.filter]?.empty || 'This collection is still empty. Open a recipe and choose this collection from its menu.'));
        }
    }

    function renderList() {
        const recipes = visibleRecipes();
        count.textContent = plural(recipes.length, 'recipe');
        meta.hidden = state.recipes.length === 0;
        tools.hidden = state.recipes.length === 0;
        replaceChildren(grid, recipes.map(card));
        renderTonight();
        renderEmpty(recipes.length);
    }

    function renderSync() {
        syncLine.textContent = SYNC_TEXT[state.sync] || '';
        syncLine.dataset.state = state.sync;
        if (!state.loaded) renderEmpty(0);
    }

    function render() {
        renderChips();
        renderList();
        renderSync();
    }

    // "/" puts you in the search field, as on many sites.
    function onKey(e) {
        if (e.key !== '/' || container.hidden || e.target.closest('input, textarea, select, dialog')) return;
        e.preventDefault();
        searchInput.focus();
    }
    document.addEventListener('keydown', onKey);

    const stop = [on('recipes', render), on('folders', render), on('sync', renderSync), on('meals', renderTonight), on('day', () => { renderTonight(); renderList(); })];
    render();

    return {
        destroy() {
            stop.forEach(off => off());
            document.removeEventListener('keydown', onKey);
        },
    };
}
