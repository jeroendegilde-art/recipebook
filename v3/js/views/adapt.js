// "Make it vegetarian." Claude rewrites the recipe; you see what changed before
// anything is saved, and the original stays unless you replace it yourself.

import { h, icon, replaceChildren, openDialog, toast } from '../dom.js';
import { state, addRecipe, updateRecipe, getRecipe } from '../store.js';
import { go, paths } from '../router.js';
import { adaptRecipe } from '../extract.js';
import { translateError } from '../messages.js';

const IDEAS = ['Make it vegetarian', 'Quicker', 'For the air fryer', 'With what most people have at home', 'Vertaal naar het Nederlands', 'Translate to English'];

export function openAdaptSheet(recipe) {
    if (!recipe) return;
    const body = h('div');
    const dialog = openDialog(body, { className: 'dialog-sheet dialog-tall' });
    let open = true;
    dialog.addEventListener('close', () => { open = false; });
    const close = label => h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, label);

    function ask(wish = '', message = '') {
        if (!state.settings.apiKey) {
            replaceChildren(body,
                h('h2', { class: 'dialog-title' }, 'Change with AI'),
                h('p', { class: 'dialog-body' }, 'Make a dish vegetarian, translate it or adapt it to your oven. This needs a Claude API key.'),
                h('div', { class: 'dialog-actions' }, close('Cancel'),
                    h('button', { class: 'btn btn-primary', type: 'button', onclick: () => { dialog.close(); go(paths.settings); } }, 'Go to settings')),
            );
            return;
        }
        const input = h('textarea', { class: 'input', rows: 2, id: 'adapt-wish', 'aria-label': 'What should change?', placeholder: 'What should change?' });
        input.value = wish;
        replaceChildren(body, h('form', {
            onsubmit: e => { e.preventDefault(); if (input.value.trim()) run(input.value.trim()); else input.focus(); },
        },
            h('h2', { class: 'dialog-title' }, 'Change with AI'),
            h('p', { class: 'dialog-body' }, `${recipe.title}. You see the result first; nothing is saved yet.`),
            input,
            h('div', { class: 'ideas' }, IDEAS.map(idea => h('button', {
                class: 'chip', type: 'button', onclick: () => { input.value = idea; run(idea); },
            }, idea))),
            h('p', { class: 'form-status is-error', role: 'alert' }, message),
            h('div', { class: 'dialog-actions' }, close('Cancel'), h('button', { class: 'btn btn-primary', type: 'submit' }, icon('wand'), 'Change it')),
        ));
        input.focus();
    }

    async function run(wish) {
        replaceChildren(body,
            h('h2', { class: 'dialog-title' }, 'Working on it…'),
            h('p', { class: 'dialog-body', role: 'status' }, `“${wish}”`),
            h('div', { class: 'dialog-actions' }, close('Cancel')),
        );
        try {
            const result = await adaptRecipe(recipe, wish);
            if (!result.ingredients.length || !result.instructions.length) throw new Error('No recipe found');
            if (open) show(result, wish);
        } catch (error) {
            if (open) ask(wish, /No recipe found/i.test(error.message) ? 'That does not fit this recipe. Try to say it differently.' : translateError(error));
        }
    }

    function show(result, wish) {
        const compare = (list, before) => {
            const old = new Set(before.map(line => line.trim()));
            return h('ul', { class: 'changes' }, list.map(line => h('li', { class: old.has(line.trim()) ? '' : 'is-new' }, line)));
        };
        const data = { title: result.title, servings: result.servings || recipe.servings, ingredients: result.ingredients, instructions: result.instructions, notes: result.notes };
        replaceChildren(body,
            h('h2', { class: 'dialog-title' }, result.title),
            h('p', { class: 'dialog-body' }, 'Changed lines are marked. Read them once before you cook from this.'),
            h('h3', null, 'Ingredients'), compare(result.ingredients, recipe.ingredients),
            h('h3', null, 'Method'), compare(result.instructions, recipe.instructions),
            result.notes && [h('h3', null, 'Notes'), h('p', { class: 'changes-notes' }, result.notes)],
            h('div', { class: 'dialog-actions dialog-actions-wrap' },
                h('button', { class: 'btn', type: 'button', onclick: () => ask(wish) }, 'Try again'),
                h('button', {
                    class: 'btn', type: 'button',
                    onclick: () => {
                        const { title, servings, ingredients, instructions, notes } = getRecipe(recipe.id) || recipe;
                        updateRecipe(recipe.id, data);
                        dialog.close();
                        toast('Recipe replaced', { action: 'Undo', onAction: () => updateRecipe(recipe.id, { title, servings, ingredients, instructions, notes }) });
                    },
                }, 'Replace original'),
                h('button', {
                    class: 'btn btn-primary', type: 'button',
                    onclick: () => {
                        const title = result.title === recipe.title ? `${result.title} (${wish.toLowerCase().slice(0, 30)})` : result.title;
                        const added = addRecipe({ ...data, title, folderId: recipe.folderId, source: recipe.source });
                        dialog.close();
                        go(paths.recipe(added.id));
                        toast('Saved as a new recipe');
                    },
                }, 'Save as new recipe'),
            ),
        );
        body.closest('dialog').scrollTop = 0;
    }

    ask();
}
