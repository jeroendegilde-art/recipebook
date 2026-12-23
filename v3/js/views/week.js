// The week menu: what you eat on which day, and one button that puts all of it
// on the shopping list.

import { h, icon, replaceChildren, toast, actionSheet, plural } from '../dom.js';
import { state, on, today, addMeals, updateMeals, removeMeals, getRecipe } from '../store.js';
import { go, paths } from '../router.js';
import { parseServings, withServings } from '../quantity.js';
import { fillDays } from '../plan.js';
import { setFactor } from '../viewstate.js';
import { cover } from './cover.js';
import { openAddToListSheet, openDaySheet, openRecipePicker, dayName, dayInSentence, shortDate } from './sheets.js';

let offset = 0; // weeks ahead; stays put while you look at a recipe

export function mountWeek(container) {
    let seed = Date.now() % 1000;
    const range = h('p', { class: 'week-range' });
    const days = h('ul', { class: 'week' });
    const actions = h('div', { class: 'button-row week-actions' });
    const prev = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Earlier', onclick: () => { offset -= 1; render(); } }, icon('back'));
    const next = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Later', onclick: () => { offset += 1; render(); } }, icon('chevron'));

    replaceChildren(container, h('div', { class: 'page page-wide' },
        h('header', { class: 'page-head' },
            h('h1', { class: 'page-title' }, 'Week menu'),
            h('div', { class: 'week-nav' }, prev, range, next),
        ),
        actions,
        days,
    ));

    const visibleDays = () => Array.from({ length: 7 }, (_, i) => today(offset * 7 + i));
    // Meals of a deleted recipe stay out of sight.
    const mealsOn = date => state.meals.filter(meal => meal.date === date && getRecipe(meal.recipeId));

    // Shopped for 4 and now 5 come: only the fifth serving goes on the list.
    // Shopping again for a meal that was complete means all of it.
    const stillNeeded = meal => (meal.listed ? meal.factor : meal.factor - meal.shopped);

    function open(meal) {
        const recipe = getRecipe(meal.recipeId);
        setFactor(recipe, meal.factor);
        go(paths.recipe(recipe.id));
    }

    const servingsOf = (recipe, factor) => {
        const base = parseServings(recipe.servings);
        if (base) return withServings(recipe.servings, Math.max(1, Math.round(base * factor)));
        return factor === 1 ? recipe.servings : `× ${factor}`;
    };

    function menu(meal) {
        const recipe = getRecipe(meal.recipeId);
        const base = parseServings(recipe.servings);
        const count = base ? Math.max(1, Math.round(base * meal.factor)) : 0;
        const resize = to => { updateMeals([meal.id], { factor: to / base }); };
        actionSheet(recipe.title, [
            { label: 'Open recipe', icon: 'book', onSelect: () => open(meal) },
            { label: 'Move to another day', icon: 'week', onSelect: () => openDaySheet(recipe, { title: 'Move to', onPick: date => {
                const from = meal.date;
                updateMeals([meal.id], { date });
                toast(`Moved to ${dayInSentence(date)}`, { action: 'Undo', onAction: () => updateMeals([meal.id], { date: from }) });
            } }) },
            base && { label: `Cook more: ${withServings(recipe.servings, count + 1)}`, icon: 'plus', onSelect: () => resize(count + 1) },
            base && count > 1 && { label: `Cook less: ${withServings(recipe.servings, count - 1)}`, icon: 'minus', onSelect: () => resize(count - 1) },
            { label: 'Shop for this meal', icon: 'basket', onSelect: () => openAddToListSheet([{ recipe, factor: stillNeeded(meal) }], { mealIds: [meal.id] }) },
            { label: 'Remove from the menu', icon: 'trash', danger: true, onSelect: () => {
                const undo = removeMeals([meal.id]);
                toast('Removed from the menu', { action: 'Undo', onAction: undo });
            } },
        ]);
    }

    function pick(date) {
        openRecipePicker({
            title: `What do you eat ${/^to/.test(dayInSentence(date)) ? '' : 'on '}${dayInSentence(date)}?`,
            onPick: recipe => addMeals([{ date, recipeId: recipe.id }]),
        });
    }

    function render() {
        const now = today();
        const dates = visibleDays();
        range.textContent = `${shortDate(dates[0])} – ${shortDate(dates[6])}`;

        replaceChildren(days, dates.map(date => {
            const meals = mealsOn(date);
            return h('li', { class: `day${date === now ? ' is-today' : ''}${date < now ? ' is-past' : ''}`, dataset: { date } },
                h('h2', { class: 'day-name' }, dayName(date, now), h('span', { class: 'day-date' }, shortDate(date))),
                h('div', { class: 'day-meals' },
                    meals.map(meal => {
                        const recipe = getRecipe(meal.recipeId);
                        const made = recipe.cooked.includes(date);
                        const facts = made ? 'Made' : [servingsOf(recipe, meal.factor), meal.listed && 'shopped for'].filter(Boolean).join(', ');
                        return h('div', { class: 'meal', dataset: { id: meal.id } },
                            h('a', {
                                class: 'meal-open', href: `#/${paths.recipe(recipe.id)}`,
                                onclick: e => { if (e.metaKey || e.ctrlKey || e.shiftKey) return; e.preventDefault(); open(meal); },
                            },
                                cover(recipe, { className: 'meal-art', shared: true }),
                                h('span', { class: 'meal-text' }, h('span', { class: 'meal-title' }, recipe.title), facts && h('span', { class: 'meal-facts' }, facts)),
                            ),
                            h('button', { class: 'icon-btn meal-more', type: 'button', 'aria-label': `Change ${recipe.title}`, onclick: () => menu(meal) }, icon('more')),
                        );
                    }),
                    h('button', {
                        class: `day-add${meals.length ? ' is-extra' : ''}`, type: 'button', 'aria-label': `Add a recipe on ${dayName(date, now)}`, onclick: () => pick(date),
                    }, icon('plus'), h('span', null, meals.length ? 'Add another' : 'Choose a recipe')),
                ),
            );
        }));

        const ahead = dates.filter(date => date >= now);
        const openDays = ahead.filter(date => mealsOn(date).length === 0);
        const toShop = ahead.flatMap(mealsOn).filter(meal => !getRecipe(meal.recipeId).cooked.includes(meal.date));
        const unlisted = toShop.filter(meal => !meal.listed);
        const shopFor = unlisted.length ? unlisted : toShop;
        replaceChildren(actions,
            toShop.length > 0 && h('button', {
                class: `btn ${unlisted.length ? 'btn-primary' : ''}`, type: 'button',
                onclick: () => openAddToListSheet(shopFor.map(meal => ({ recipe: getRecipe(meal.recipeId), factor: stillNeeded(meal) })), { mealIds: shopFor.map(meal => meal.id) }),
            }, icon('basket'), unlisted.length ? `Shop for ${plural(unlisted.length, 'meal')}` : 'Shop again'),
            openDays.length > 0 && state.recipes.length > 0 && h('button', {
                class: 'btn', type: 'button',
                onclick: () => {
                    seed += 1;
                    const planned = state.meals.filter(meal => dates.includes(meal.date));
                    const ideas = fillDays(openDays, state.recipes, { today: now, planned, seed });
                    if (ideas.length === 0) { toast('Every dinner in your book is already on this menu.'); return; }
                    const undo = addMeals(ideas);
                    toast(ideas.length < openDays.length ? `Filled ${plural(ideas.length, 'day')}. Your book has no more dinners.` : `Filled ${plural(ideas.length, 'day')}`,
                        { action: 'Undo', onAction: undo });
                },
            }, icon('shuffle'), openDays.length === 7 ? 'Fill the week for me' : 'Fill open days'),
            offset !== 0 && h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => { offset = 0; render(); } }, 'Back to this week'),
        );
    }

    const stop = [on('meals', render), on('recipes', render), on('day', render)];
    render();
    return { destroy() { stop.forEach(off => off()); } };
}
