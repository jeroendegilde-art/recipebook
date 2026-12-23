// Sheets that several screens share: pick a day, pick a recipe, pick
// ingredients, and "did you make it?".

import { h, icon, replaceChildren, openDialog, toast, plural } from '../dom.js';
import { state, today, dateKey, addMeals, updateMeals, markCooked, addShoppingItems } from '../store.js';
import { go, paths } from '../router.js';
import { scaleIngredient, isHeading } from '../quantity.js';
import { isStaple, matchesQuery, queryRank } from '../pantry.js';
import { lastCooked, ago, appeal } from '../plan.js';
import { cover } from './cover.js';

export const dayName = (key, now = today()) => {
    if (key === now) return 'Today';
    const [y, m, d] = key.split('-').map(Number);
    const date = new Date(y, m - 1, d);
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    if (key === dateKey(tomorrow)) return 'Tomorrow';
    return date.toLocaleDateString('en-GB', { weekday: 'long' });
};
/** "today", "tomorrow", "Friday" */
export const dayInSentence = key => dayName(key).replace(/^To/, 'to');
export const shortDate = key => {
    const [y, m, d] = key.split('-').map(Number);
    return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
};

/** Put one recipe on a day in the coming two weeks. onPick(date) replaces the default. */
export function openDaySheet(recipe, { factor = 1, title = 'Plan for', onPick } = {}) {
    const days = Array.from({ length: 14 }, (_, i) => today(i));
    const pick = date => {
        dialog.close();
        if (onPick) { onPick(date); return; }
        const undo = addMeals([{ date, recipeId: recipe.id, factor }]);
        toast(`Planned for ${dayInSentence(date)}`, { action: 'Undo', onAction: undo });
    };
    const dialog = openDialog([
        h('h2', { class: 'dialog-title' }, title),
        h('p', { class: 'dialog-body' }, recipe.title),
        h('ul', { class: 'day-list' }, days.map(date => {
            const meals = state.meals.filter(meal => meal.date === date).map(meal => state.recipes.find(r => r.id === meal.recipeId)?.title).filter(Boolean);
            return h('li', null, h('button', { class: 'day-pick', type: 'button', dataset: { date }, onclick: () => pick(date) },
                h('span', { class: 'day-pick-name' }, dayName(date), h('span', { class: 'day-pick-date' }, shortDate(date))),
                h('span', { class: 'day-pick-meal' }, meals.join(', ')),
            ));
        })),
        h('div', { class: 'dialog-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'Cancel')),
    ], { className: 'dialog-sheet' });
}

/** Choose a recipe from the book. Without a search: the best ideas first. */
export function openRecipePicker({ title, onPick }) {
    const now = today();
    const results = h('ul', { class: 'pick-list' });
    const query = h('input', {
        class: 'search-input', type: 'search', autocomplete: 'off', enterkeyhint: 'search',
        'aria-label': 'Search recipes', placeholder: 'Search a dish or an ingredient', oninput: () => show(),
    });
    const ranked = state.recipes.slice().sort((a, b) => appeal(b, { today: now }) - appeal(a, { today: now }));

    function show() {
        const words = query.value.trim();
        const found = words
            ? ranked.filter(r => matchesQuery(r, words)).sort((a, b) => queryRank(b, words) - queryRank(a, words)) : ranked;
        replaceChildren(results, found.length === 0
            ? h('li', { class: 'muted pick-none' }, state.recipes.length ? 'No recipe with that.' : 'There are no recipes in your book yet.')
            : found.slice(0, 60).map(recipe => h('li', null, h('button', {
                class: 'pick', type: 'button', dataset: { id: recipe.id }, onclick: () => { dialog.close(); onPick(recipe); },
            },
                cover(recipe, { className: 'cover-small' }),
                h('span', { class: 'pick-text' },
                    h('span', { class: 'pick-title' }, recipe.title),
                    h('span', { class: 'pick-facts' }, lastCooked(recipe) ? `Last made ${ago(lastCooked(recipe), now)}` : 'Never made')),
            ))));
    }

    const dialog = openDialog([
        h('h2', { class: 'dialog-title' }, title),
        h('label', { class: 'search' }, icon('search'), query),
        results,
        h('div', { class: 'dialog-actions' }, h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'Cancel')),
    ], { className: 'dialog-sheet dialog-tall' });
    show();
}

/**
 * Tick ingredients of one or more recipes and send them somewhere.
 * groups: [{ recipe, factor }]
 * onConfirm: async ([{ text, recipeTitle }]) => void. Throwing keeps the sheet open and shows the message.
 */
export function openIngredientPicker({ title, groups, verb, busyLabel = 'Working…', onConfirm }) {
    const all = groups.map(({ recipe, factor }) => ({
        recipe,
        items: recipe.ingredients.filter(text => !isHeading(text))
            .map(text => ({ text: scaleIngredient(text, factor), recipeTitle: recipe.title, staple: isStaple(text), on: !isStaple(text) })),
    })).filter(group => group.items.length > 0);
    const items = all.flatMap(group => group.items);
    const hasStaples = items.some(item => item.staple);

    const status = h('p', { class: 'form-status', role: 'status' });
    const toggleAll = h('button', { class: 'btn btn-quiet', type: 'button' });
    const confirm = h('button', { class: 'btn btn-primary', type: 'button' });

    function refresh() {
        const selected = items.filter(i => i.on).length;
        toggleAll.textContent = selected === items.length ? 'Select none' : 'Select all';
        confirm.textContent = `${verb} ${plural(selected, 'ingredient')}`;
        confirm.disabled = selected === 0;
        items.forEach(item => {
            item.el.setAttribute('aria-checked', String(item.on));
            item.el.classList.toggle('is-off', !item.on);
            item.el.firstChild.classList.toggle('is-on', item.on);
        });
    }

    for (const item of items) {
        item.el = h('button', { class: 'tick-row', type: 'button', role: 'checkbox', onclick: () => { item.on = !item.on; refresh(); } },
            h('span', { class: 'checkbox' }, icon('check')), h('span', { class: 'tick-text' }, item.text));
    }
    toggleAll.addEventListener('click', () => {
        const every = items.every(i => i.on);
        items.forEach(i => { i.on = !every; });
        refresh();
    });
    confirm.addEventListener('click', async () => {
        confirm.disabled = true;
        confirm.textContent = busyLabel;
        status.textContent = '';
        try {
            await onConfirm(items.filter(i => i.on).map(({ text, recipeTitle }) => ({ text, recipeTitle })));
            dialog.close();
        } catch (error) {
            refresh();
            status.textContent = error.message;
        }
    });

    const dialog = openDialog([
        h('h2', { class: 'dialog-title' }, title),
        hasStaples && h('p', { class: 'dialog-body' }, 'Water, oil, salt and pepper are off. Tick them if you ran out.'),
        toggleAll,
        all.map(({ recipe, items: rows }) => h('section', { class: 'tick-group' },
            h('h3', null, recipe.title),
            h('ul', null, rows.map(item => h('li', null, item.el))))),
        status,
        h('div', { class: 'dialog-actions' },
            h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'Cancel'),
            confirm,
        ),
    ], { className: 'dialog-sheet' });
    refresh();
}

/** Ingredients of recipes to the shopping list. mealIds: these get marked as shopped for. */
export function openAddToListSheet(groups, { mealIds = [] } = {}) {
    openIngredientPicker({
        title: 'Add to shopping list', groups, verb: 'Add',
        onConfirm: entries => {
            const { added, merged } = addShoppingItems(entries);
            if (mealIds.length) updateMeals(mealIds, meal => ({ shopped: meal.factor }));
            const parts = [];
            if (added > 0) parts.push(`${added} added`);
            if (merged > 0) parts.push(`${merged} combined`);
            toast(parts.join(', ') || 'Nothing to add', { action: 'Open list', onAction: () => go(paths.shopping) });
        },
    });
}

/** After cooking: keep the day, and what to do differently next time. */
export function openCookedSheet(recipe, { onDone } = {}) {
    const note = h('textarea', { class: 'input', rows: 2, id: 'cooked-note', placeholder: 'Less salt. Double the sauce.' });
    let saved = false;
    const dialog = openDialog(h('form', {
        onsubmit: e => {
            e.preventDefault();
            saved = true;
            const undo = markCooked(recipe.id, note.value);
            dialog.close();
            // Cook mode closes right after this; the toast stays for the recipe below.
            toast('Added to your cooking log', { action: 'Undo', onAction: undo, stay: true });
        },
    },
        cover(recipe, { className: 'cover-banner' }),
        h('h2', { class: 'dialog-title' }, 'Enjoy your meal'),
        h('p', { class: 'dialog-body' }, recipe.cooked.length > 0
            ? `You made this ${plural(recipe.cooked.length, 'time')} before. Add today?` : 'Your first time making this. Add it to the log?'),
        h('label', { class: 'field' }, h('span', { class: 'field-label' }, 'For next time (optional)'), note),
        h('div', { class: 'dialog-actions' },
            h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'Skip'),
            h('button', { class: 'btn btn-primary', type: 'submit', autofocus: true }, 'Add to log'),
        ),
    ), { className: 'dialog-sheet' });
    dialog.addEventListener('close', () => { if (dialog.returnValue !== 'route') onDone?.(saved); });
}
