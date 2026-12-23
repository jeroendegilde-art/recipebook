// Cook mode: the whole method at a glance, large enough to read from the
// counter. Every step is visible; the one you are on is open, with exactly the
// ingredients it needs and a timer for the time it takes. Tap any step to move
// there. The screen stays on while this mode is open (if the device can).

import { h, icon, replaceChildren, openDialog, calmMotion } from '../dom.js';
import { state, on, getRecipe } from '../store.js';
import { back, paths } from '../router.js';
import { scaleIngredient, splitIngredient } from '../quantity.js';
import { ingredientsInStep } from '../pantry.js';
import { methodLines, findTimes, formatDuration } from '../steps.js';
import { getFactor, getStep, setStep, scaleInfo } from '../viewstate.js';
import { paint } from './cover.js';
import { stepText, beginTimer } from './step.js';
import { ingredientList } from './ingredients.js';
import { openCookedSheet } from './sheets.js';

function scaleNote(recipe) {
    const info = scaleInfo(recipe);
    if (info.mode === 'servings') return info.label;
    return info.factor === 1 ? '' : `Quantities × ${info.factor}`;
}

export function mountCook(container, id) {
    let wakeLock = null;
    let lastSignature = null;
    let stepItems = [];  // the numbered steps, in order
    let lines = [];
    let alive = true;

    const close = () => back(paths.recipe(id));
    const title = h('h1', { class: 'cook-title' });
    const ticks = h('div', { class: 'cook-ticks', 'aria-hidden': 'true' });
    const side = h('aside', { class: 'cook-side', 'aria-label': 'Ingredients' });
    const steps = h('ol', { class: 'cook-steps' });
    const prev = h('button', { class: 'btn btn-big', type: 'button', onclick: () => move(-1) }, 'Back');
    const next = h('button', { class: 'btn btn-primary btn-big cook-next', type: 'button', onclick: () => move(1) });
    const root = h('div', { class: 'cook' },
        h('header', { class: 'cook-head' },
            h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Stop cooking', onclick: close }, icon('close')),
            title,
            h('button', { class: 'btn btn-small cook-ingredients-btn', type: 'button', onclick: showIngredients }, icon('list'), 'Ingredients'),
            ticks,
        ),
        h('div', { class: 'cook-body' }, side, steps),
        h('footer', { class: 'cook-foot' }, prev, next),
    );
    replaceChildren(container, root);

    const total = () => stepItems.length;
    const currentStep = recipe => Math.min(getStep(recipe), Math.max(0, total() - 1));

    function goTo(index, { scroll = true } = {}) {
        const recipe = getRecipe(id);
        if (!recipe) return;
        setStep(recipe, index);
        mark(recipe);
        if (scroll) stepItems[currentStep(recipe)]?.scrollIntoView({ block: 'center', behavior: calmMotion() ? 'auto' : 'smooth' });
    }

    function move(delta) {
        const recipe = getRecipe(id);
        if (!recipe || total() === 0) { close(); return; }
        const target = currentStep(recipe) + delta;
        if (target >= total()) { finish(recipe); return; }
        if (target >= 0) goTo(target);
    }

    function finish(recipe) {
        openCookedSheet(recipe, {
            onDone: saved => {
                if (!alive) return;
                if (saved) setStep(recipe, 0); // next time you start at the beginning
                close();
            },
        });
    }

    // Update which step is open, without rebuilding the list.
    function mark(recipe) {
        const current = currentStep(recipe);
        stepItems.forEach((item, index) => {
            item.classList.toggle('is-done', index < current);
            item.classList.toggle('is-current', index === current);
            if (index === current) item.setAttribute('aria-current', 'step'); else item.removeAttribute('aria-current');
        });
        [...ticks.children].forEach((tick, index) => {
            tick.className = index < current ? 'is-done' : index === current ? 'is-current' : '';
        });
        prev.disabled = current === 0;
        next.textContent = current >= total() - 1 ? 'Finish' : 'Next step';
    }

    function stepItem(line, index, recipe, factor) {
        const needs = ingredientsInStep(line.text, recipe.ingredients).map(i => splitIngredient(scaleIngredient(recipe.ingredients[i], factor)));
        const times = findTimes(line.text);
        const item = h('li', { class: 'cook-step', onclick: () => goTo(index, { scroll: false }) },
            h('button', { class: 'cook-step-n', type: 'button', 'aria-label': `Step ${line.n}` }, line.n),
            h('div', { class: 'cook-step-body' },
                h('p', { class: 'cook-step-text' }, stepText(line.text, recipe)),
                (needs.length > 0 || times.length > 0) && h('div', { class: 'cook-step-extra' },
                    needs.length > 0 && h('ul', { class: 'needs', 'aria-label': 'You need' }, needs.map(({ amount, name }) => h('li', null,
                        amount && h('b', null, amount), amount && ' ', name))),
                    times.length > 0 && h('div', { class: 'cook-timers' }, times.map(time => h('button', {
                        class: 'btn btn-timer', type: 'button',
                        onclick: e => { e.stopPropagation(); beginTimer(line.text, time.seconds, recipe); },
                    }, icon('timer'), `Start ${formatDuration(time.seconds)}`))),
                ),
            ),
        );
        return item;
    }

    function render() {
        const recipe = getRecipe(id);
        if (!recipe || recipe.instructions.length === 0) {
            lastSignature = null;
            stepItems = [];
            title.textContent = recipe?.title || '';
            replaceChildren(ticks);
            replaceChildren(side);
            replaceChildren(steps, h('li', { class: 'empty' }, h('p', null,
                recipe ? 'This recipe has no steps.' : (state.loaded ? 'This recipe no longer exists.' : 'Getting your recipe…'))));
            prev.hidden = true;
            next.textContent = 'Close';
            return;
        }

        const factor = getFactor(recipe);
        const signature = JSON.stringify([recipe.title, recipe.ingredients, recipe.instructions, factor]);
        if (signature !== lastSignature) {
            lastSignature = signature;
            paint(root, recipe);
            title.textContent = recipe.title;
            lines = methodLines(recipe);
            stepItems = [];
            replaceChildren(steps, lines.map(line => {
                if (line.heading) return h('li', { class: 'cook-heading' }, line.heading);
                const item = stepItem(line, stepItems.length, recipe, factor);
                stepItems.push(item);
                return item;
            }));
            replaceChildren(ticks, stepItems.map(() => h('i')));
            renderSide(recipe, factor);
        }
        prev.hidden = false;
        mark(recipe);
    }

    function renderSide(recipe, factor) {
        const note = scaleNote(recipe);
        replaceChildren(side,
            h('h2', null, 'Ingredients'),
            note && h('p', { class: 'cook-side-note' }, note),
            recipe.ingredients.length > 0 ? ingredientList(recipe, factor) : h('p', { class: 'muted' }, 'No ingredients saved.'),
        );
    }

    // On a phone the ingredients open as a sheet over the steps.
    function showIngredients() {
        const recipe = getRecipe(id);
        if (!recipe) return;
        const note = scaleNote(recipe);
        const dialog = openDialog([
            h('h2', { class: 'dialog-title' }, 'Ingredients'),
            note && h('p', { class: 'dialog-body' }, note),
            ingredientList(recipe, getFactor(recipe)),
            h('div', { class: 'dialog-actions' },
                h('button', { class: 'btn btn-primary', type: 'button', onclick: () => dialog.close() }, 'Close'),
            ),
        ], { className: 'dialog-sheet' });
        // Checks made in the sheet show up in the side list on wide screens.
        dialog.addEventListener('close', () => { const now = getRecipe(id); if (alive && now) renderSide(now, getFactor(now)); });
    }

    // Keep the screen on. If that fails, cook mode simply carries on.
    async function keepAwake() {
        if (!('wakeLock' in navigator) || wakeLock || document.visibilityState !== 'visible') return;
        try {
            const lock = await navigator.wakeLock.request('screen');
            if (!alive) { lock.release().catch(() => {}); return; }
            wakeLock = lock;
            wakeLock.addEventListener('release', () => { wakeLock = null; });
        } catch { wakeLock = null; }
    }

    function onKey(e) {
        if (document.querySelector('dialog[open]')) return;
        if (e.key === 'ArrowDown' || e.key === 'ArrowRight') { e.preventDefault(); move(1); }
        else if (e.key === 'ArrowUp' || e.key === 'ArrowLeft') { e.preventDefault(); move(-1); }
        else if (e.key === 'Escape') close();
    }

    document.addEventListener('keydown', onKey);
    document.addEventListener('visibilitychange', keepAwake);
    const stop = on('recipes', render);
    keepAwake();
    render();
    // Open where you left off, without animating the first scroll.
    const recipe = getRecipe(id);
    if (recipe && currentStep(recipe) > 0) stepItems[currentStep(recipe)]?.scrollIntoView({ block: 'center' });

    return {
        destroy() {
            alive = false;
            stop();
            document.removeEventListener('keydown', onKey);
            document.removeEventListener('visibilitychange', keepAwake);
            wakeLock?.release().catch(() => {});
            wakeLock = null;
        },
    };
}
