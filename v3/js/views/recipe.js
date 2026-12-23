// The recipe screen. Redraws only when the recipe itself has changed, and
// never touches the scroll position. Scale and checks live in viewstate.

import { h, icon, replaceChildren, toast, confirmDialog, promptDialog, actionSheet, safeUrl, hostName, plural } from '../dom.js';
import { state, on, today, getRecipe, getFolder, updateRecipe, deleteRecipe, addFolder, markCooked } from '../store.js';
import { go, back, replace, paths } from '../router.js';
import { scaleIngredient } from '../quantity.js';
import { clockMinutes, formatDuration, methodLines } from '../steps.js';
import { lastCooked, ago } from '../plan.js';
import { getFactor, setFactor, scaleInfo, getChecked, clearChecked } from '../viewstate.js';
import { fetchRecipeFromUrl, extractRecipeWithClaude } from '../extract.js';
import { translateError } from '../messages.js';
import { loadPdfLibrary, recipePdfFile, sharePdf } from '../pdf.js';
import { downscale } from '../photo.js';
import { cover, paint } from './cover.js';
import { stepText } from './step.js';
import { openNookSheet } from './nook.js';
import { openAddToListSheet, openDaySheet, dayInSentence } from './sheets.js';
import { openAdaptSheet } from './adapt.js';
import { ingredientList } from './ingredients.js';

const FACTORS = [[0.5, '½×'], [1, '1×'], [2, '2×'], [3, '3×']];

export function recipeAsText(recipe, factor = 1) {
    const lines = [recipe.title];
    if (recipe.servings) lines.push(recipe.servings);
    lines.push('', 'Ingredients', ...recipe.ingredients.map(i => `- ${scaleIngredient(i, factor)}`));
    lines.push('', 'Method', ...recipe.instructions.map((s, i) => `${i + 1}. ${s}`));
    if (recipe.notes) lines.push('', 'Notes', recipe.notes);
    if (safeUrl(recipe.source)) lines.push('', recipe.source);
    return lines.join('\n');
}

export function mountRecipe(container, id) {
    let lastSignature = null;
    let busy = false;
    const content = h('article', { class: 'recipe' });
    const starButton = h('button', { class: 'icon-btn star-btn', type: 'button', onclick: toggleFavorite });
    const moreButton = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'More actions', onclick: openMenu }, icon('more'));
    const backButton = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back', onclick: () => back(paths.home) }, icon('back'));
    const bar = h('div', { class: 'recipe-bar' }, backButton, h('div', { class: 'recipe-bar-end' }, starButton, moreButton));
    replaceChildren(container, content);

    function toggleFavorite() {
        const recipe = getRecipe(id);
        if (recipe) updateRecipe(id, { favorite: !recipe.favorite });
    }

    // --- Actions from the menu ---

    function openMenu() {
        const recipe = getRecipe(id);
        if (!recipe) return;
        // Fetch the PDF library now, so 'Save as PDF' answers within the tap.
        loadPdfLibrary().catch(() => {});
        actionSheet(recipe.title, [
            { label: 'Edit', icon: 'edit', onSelect: () => go(paths.edit(id)) },
            { label: 'Choose collection', icon: 'folder', onSelect: chooseFolder },
            { label: 'Change with AI', icon: 'wand', onSelect: () => openAdaptSheet(getRecipe(id)) },
            state.settings.apiKey && { label: 'Read again with AI', icon: 'refresh', onSelect: rescan },
            { label: recipe.image ? 'Replace the photo' : 'Add your own photo', icon: 'camera', onSelect: () => photoInput.click() },
            recipe.image && { label: 'Use the drawn cover', icon: 'close', onSelect: removePhoto },
            { label: 'Share', icon: 'share', onSelect: share },
            { label: 'Save as PDF', icon: 'file', onSelect: savePdf },
            { label: 'Print', icon: 'print', onSelect: () => window.print() },
            { label: 'Delete', icon: 'trash', danger: true, onSelect: remove },
        ]);
    }

    // Your own photo goes into the recipe itself, small enough for the database.
    const photoInput = h('input', { type: 'file', accept: 'image/*' });
    photoInput.addEventListener('change', async () => {
        const file = photoInput.files[0];
        photoInput.value = '';
        if (!file) return;
        try {
            const photo = await downscale(file, { edge: 1000, quality: 0.75, maxBytes: 180000 });
            const before = getRecipe(id)?.image || '';
            updateRecipe(id, { image: photo.base64 });
            toast('Photo added', { action: 'Undo', onAction: () => updateRecipe(id, { image: before }) });
        } catch (error) { toast(error.message, { tone: 'error' }); }
    });

    function removePhoto() {
        const before = getRecipe(id)?.image || '';
        updateRecipe(id, { image: '' });
        toast('Photo removed', { action: 'Undo', onAction: () => updateRecipe(id, { image: before }) });
    }

    function chooseFolder() {
        const recipe = getRecipe(id);
        if (!recipe) return;
        const move = (folderId, name) => {
            updateRecipe(id, { folderId });
            toast(folderId ? `Moved to ${name}` : 'Removed from collection');
        };
        actionSheet('Collection', [
            { label: 'No collection', checked: !recipe.folderId, onSelect: () => move('', '') },
            ...state.folders.map(f => ({
                label: f.name, icon: 'folder', checked: recipe.folderId === f.id, onSelect: () => move(f.id, f.name),
            })),
            {
                label: 'New collection', icon: 'plus',
                onSelect: async () => {
                    const name = await promptDialog({ title: 'New collection', label: 'Name', confirmLabel: 'Create' });
                    if (name) move(addFolder(name).id, name);
                },
            },
        ]);
    }

    async function share() {
        const recipe = getRecipe(id);
        if (!recipe) return;
        const text = recipeAsText(recipe, getFactor(recipe));
        try {
            if (navigator.share) await navigator.share({ title: recipe.title, text });
            else { await navigator.clipboard.writeText(text); toast('Recipe copied'); }
        } catch (error) {
            if (error?.name !== 'AbortError') toast('Could not share the recipe', { tone: 'error' });
        }
    }

    // A real PDF file, not the print dialog: that does not work in an app on
    // the home screen of an iPhone.
    async function savePdf() {
        const recipe = getRecipe(id);
        if (!recipe) return;
        try {
            const file = await recipePdfFile(recipe, getFactor(recipe));
            const deliver = async () => {
                const result = await sharePdf(file, recipe.title);
                if (result === 'downloaded') toast('PDF saved');
                // Too slow for the first tap: ask for a second one.
                if (result === 'needs-tap') toast('The PDF is ready', { action: 'Share', onAction: deliver, duration: 15000 });
            };
            await deliver();
        } catch (error) {
            console.error(error);
            toast(/library not loaded/i.test(error?.message || '')
                ? 'Could not load the PDF maker. Check your connection.'
                : 'Could not make the PDF', { tone: 'error', duration: 6000 });
        }
    }

    async function remove() {
        const recipe = getRecipe(id);
        if (!recipe) return;
        const ok = await confirmDialog({
            title: 'Delete recipe?', body: recipe.title, confirmLabel: 'Delete', danger: true,
        });
        if (!ok) return;
        const undo = deleteRecipe(id);
        replace(paths.home);
        toast('Recipe deleted', { action: 'Undo', onAction: () => undo?.() });
    }

    // Same approach as v1: fetch the source again if there is one, and let the
    // model structure the text again.
    async function rescan() {
        const recipe = getRecipe(id);
        if (!recipe || busy) return;
        const ok = await confirmDialog({
            title: 'Read again?',
            body: 'Title, ingredients and method will be overwritten. Your notes and your own photo stay.',
            confirmLabel: 'Read again',
        });
        if (!ok) return;

        busy = true;
        toast('Reading the recipe…', { duration: 60000 });
        try {
            let fresh = null;
            if (safeUrl(recipe.source)) {
                try { fresh = await fetchRecipeFromUrl(recipe.source); } catch { /* fall back to the current text */ }
            }
            const base = fresh || recipe;
            const text = [
                `Recipe: ${base.title}`,
                base.servings ? `Servings: ${base.servings}` : '',
                '', 'Ingredients:', ...(base.ingredients || []),
                '', 'Instructions:', ...(base.instructions || []).map((s, i) => `${i + 1}. ${s}`),
                base.notes ? `Notes: ${base.notes}` : '',
            ].join('\n');
            const result = await extractRecipeWithClaude(text, recipe.source || '');
            // Half a recipe must not replace a whole one.
            if (!result.ingredients?.length || (recipe.instructions.length > 0 && !result.instructions?.length)) throw new Error('No recipe found');
            const now = getRecipe(id);
            if (!now) return;
            const before = { title: now.title, ingredients: now.ingredients, instructions: now.instructions, notes: now.notes, servings: now.servings };
            const ownPhoto = now.photoStripped || now.image.startsWith('data:');
            if (!ownPhoto) before.image = now.image;
            updateRecipe(id, {
                title: result.title || recipe.title,
                ingredients: result.ingredients,
                instructions: result.instructions || [],
                notes: now.notes || result.notes || '',
                servings: result.servings || recipe.servings || '',
                ...(!ownPhoto && fresh?.image ? { image: fresh.image } : {}),
            });
            toast('Recipe updated', { action: 'Undo', onAction: () => updateRecipe(id, before) });
        } catch (error) {
            toast(translateError(error), { tone: 'error', duration: 6000 });
        } finally {
            busy = false;
        }
    }

    // --- Parts of the page ---

    function scaler(recipe, rerender) {
        const info = scaleInfo(recipe);
        const set = factor => {
            const label = document.activeElement?.getAttribute('aria-label');
            setFactor(recipe, factor);
            rerender();
            // The buttons are new now. Keyboard users stay where they were.
            if (label) [...content.querySelectorAll('.scaler button')].find(b => b.getAttribute('aria-label') === label)?.focus({ preventScroll: true });
        };

        if (info.mode === 'servings') {
            const step = delta => set(Math.max(1, info.count + delta) / info.base);
            return h('div', { class: 'scaler' },
                h('div', { class: 'stepper', role: 'group', 'aria-label': 'Number of servings' },
                    h('button', { class: 'stepper-btn', type: 'button', 'aria-label': 'Fewer', disabled: info.count <= 1, onclick: () => step(-1) }, icon('minus')),
                    h('span', { class: 'stepper-value', 'aria-live': 'polite' }, info.label),
                    h('button', { class: 'stepper-btn', type: 'button', 'aria-label': 'More', onclick: () => step(1) }, icon('plus')),
                ),
                info.count !== info.base && h('button', { class: 'btn btn-quiet', type: 'button', onclick: () => set(1) },
                    `Back to ${info.base}`),
            );
        }
        return h('div', { class: 'scaler' },
            h('div', { class: 'segmented', role: 'group', 'aria-label': 'Quantity' },
                FACTORS.map(([factor, label]) => h('button', {
                    class: `segment${info.factor === factor ? ' is-selected' : ''}`, type: 'button',
                    'aria-pressed': String(info.factor === factor), onclick: () => set(factor),
                }, label)),
            ),
        );
    }

    function ingredients(recipe, rerender) {
        const factor = getFactor(recipe);
        const checked = getChecked(recipe);
        const resetButton = h('button', {
            class: 'btn btn-quiet', type: 'button', hidden: checked.size === 0,
            onclick: () => { clearChecked(recipe); rerender(); },
        }, 'Clear checks');
        const hasNook = state.settings.nookUrl && state.settings.nookToken;

        return h('section', { class: 'recipe-ingredients' },
            h('h2', null, 'Ingredients'),
            scaler(recipe, rerender),
            ingredientList(recipe, factor, now => { resetButton.hidden = now.size === 0; }),
            h('div', { class: 'button-row' },
                h('button', {
                    class: 'btn btn-small', type: 'button', onclick: () => openAddToListSheet([{ recipe, factor }]),
                }, icon('basket'), 'Add to list'),
                hasNook && h('button', {
                    class: 'btn btn-small', type: 'button', onclick: () => openNookSheet(recipe, factor),
                }, icon('out'), 'Send to Nook'),
                h('button', {
                    class: 'btn btn-small', type: 'button',
                    onclick: async () => {
                        try {
                            await navigator.clipboard.writeText(recipe.ingredients.map(i => scaleIngredient(i, factor)).join('\n'));
                            toast('Ingredients copied');
                        } catch { toast('Could not copy the ingredients', { tone: 'error' }); }
                    },
                }, icon('copy'), 'Copy'),
                resetButton,
            ),
        );
    }

    function method(recipe) {
        const scaled = getFactor(recipe) !== 1;
        return h('section', { class: 'recipe-method' },
            h('h2', null, 'Method'),
            scaled && recipe.instructions.some(step => /\d\s*(?:g|gr|gram|kg|ml|cl|dl|l|tbsp|tsp|el|tl|cups?)\b/i.test(step))
                && h('p', { class: 'method-note' }, 'Amounts mentioned inside the steps are still for the original quantity.'),
            recipe.instructions.length > 0
                ? h('ol', { class: 'steps' }, methodLines(recipe).map(line => (line.heading
                    ? h('li', { class: 'step-heading' }, line.heading)
                    : h('li', { class: 'step' }, h('span', { class: 'step-n', 'aria-hidden': 'true' }, line.n), h('p', null, stepText(line.text, recipe))))))
                : h('p', { class: 'muted' }, 'No method saved.'),
        );
    }

    function log(recipe) {
        const now = today();
        const made = recipe.cooked.includes(now);
        const summary = recipe.cooked.length === 0 ? 'You have not made this yet.'
            : `Made ${plural(recipe.cooked.length, 'time')}, last ${ago(lastCooked(recipe), now)}.`;
        return h('section', { class: 'recipe-log' },
            h('h2', null, 'Cooking log'),
            h('p', null, summary),
            recipe.cooked.length > 1 && h('ul', { class: 'log-days' }, recipe.cooked.slice(-8).reverse().map(date => {
                const [y, m, d] = date.split('-').map(Number);
                return h('li', null, new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: y === new Date().getFullYear() ? undefined : 'numeric' }));
            })),
            h('button', {
                class: 'btn btn-small', type: 'button',
                onclick: () => {
                    if (today() !== now) { render(true); return; } // past midnight on this screen
                    if (made) { updateRecipe(id, { cooked: recipe.cooked.filter(date => date !== now) }); return; }
                    const undo = markCooked(id);
                    toast('Added to your cooking log', { action: 'Undo', onAction: undo });
                },
            }, icon(made ? 'close' : 'check'), made ? 'Not made today after all' : 'I made this today'),
        );
    }

    function render(force = false) {
        const recipe = getRecipe(id);

        if (!recipe) {
            lastSignature = null;
            replaceChildren(content, h('div', { class: 'page' }, state.loaded
                ? h('div', { class: 'empty' },
                    h('p', { class: 'empty-title' }, 'This recipe no longer exists'),
                    h('p', null, 'It was deleted, possibly on another device.'),
                    h('button', { class: 'btn btn-primary', type: 'button', onclick: () => replace(paths.home) }, 'Go to all recipes'))
                : h('div', { class: 'empty' }, h('p', null, 'Getting your recipe…'))));
            return;
        }

        const folder = getFolder(recipe.folderId);
        const hasNook = !!(state.settings.nookUrl && state.settings.nookToken);
        const next = state.meals.find(meal => meal.recipeId === id && meal.date >= today());
        const signature = JSON.stringify([recipe, folder?.name, hasNook, next?.date, today()]);
        if (!force && signature === lastSignature) return;
        lastSignature = signature;
        document.title = recipe.title;

        starButton.classList.toggle('is-on', recipe.favorite);
        starButton.setAttribute('aria-pressed', String(recipe.favorite));
        starButton.setAttribute('aria-label', recipe.favorite ? 'Favorite. Tap to remove.' : 'Add to favorites');
        replaceChildren(starButton, icon('star', { filled: recipe.favorite }));

        const sourceUrl = safeUrl(recipe.source);
        const rerender = () => render(true);
        const minutes = clockMinutes(recipe);
        const facts = [
            recipe.servings,
            minutes > 0 && h('span', { title: 'All times in the method added up. Chopping comes on top.' }, `${formatDuration(minutes * 60)} on the clock`),
            folder?.name,
            sourceUrl ? h('a', { href: sourceUrl, target: '_blank', rel: 'noopener noreferrer' }, hostName(sourceUrl)) : recipe.source,
        ].filter(Boolean).flatMap((fact, i) => (i ? [', ', fact] : [fact]));

        // Rebuilding the picture makes it flash. Keep it when it is still right.
        const picture = `${recipe.image.length}|${recipe.image.slice(-60)}|${recipe.title}|${recipe.ingredients.join()}`;
        const kept = content.querySelector('.hero-art');
        const art = kept?.dataset.picture === picture ? kept
            : h('div', { class: 'hero-art', dataset: { picture } }, cover(recipe, { shared: true, eager: true }));

        const hero = paint(h('header', { class: `hero hero-recipe${recipe.image ? ' has-photo' : ''}` },
            art,
            h('div', { class: 'hero-text' },
                h('h1', { class: `hero-title${recipe.title.length > 42 ? ' is-long' : ''}` }, recipe.title),
                facts.length > 0 && h('p', { class: 'hero-facts' }, facts),
                next && h('p', { class: 'hero-lead' }, `On the menu ${/^to/.test(dayInSentence(next.date)) ? '' : 'on '}${dayInSentence(next.date)}`),
                h('div', { class: 'hero-actions' },
                    recipe.instructions.length > 0 && h('button', {
                        class: 'btn btn-ink btn-big cook-start', type: 'button', onclick: () => go(paths.cook(id)),
                    }, icon('pot'), 'Start cooking'),
                    h('button', {
                        class: 'btn btn-ghost btn-big', type: 'button', onclick: () => openDaySheet(recipe, { factor: getFactor(recipe) }),
                    }, icon('week'), 'Plan'),
                ),
            ),
            bar,
        ), recipe);

        replaceChildren(content,
            hero,
            h('div', { class: 'recipe-body' },
                recipe.ingredients.length > 0
                    ? ingredients(recipe, rerender)
                    : h('section', { class: 'recipe-ingredients' }, h('h2', null, 'Ingredients'), h('p', { class: 'muted' }, 'No ingredients saved.')),
                h('div', { class: 'recipe-main' },
                    method(recipe),
                    recipe.notes && h('section', { class: 'recipe-notes' }, h('h2', null, 'Notes'), h('p', null, recipe.notes)),
                    log(recipe),
                ),
            ),
        );
    }

    const stop = ['recipes', 'folders', 'settings', 'meals', 'day'].map(topic => on(topic, () => render()));
    render();

    return {
        destroy() { stop.forEach(off => off()); },
    };
}
