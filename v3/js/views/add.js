// Add a recipe. One field takes a link or a pasted text and sees by itself
// which it is; next to it a photo, a PDF, or typing it in.
// The reading itself happens in extract.js (ported from v1).

import { h, icon, replaceChildren, toast, confirmDialog, safeUrl, plural } from '../dom.js';
import { state, on, addRecipe, settingsReady } from '../store.js';
import { getDraft } from '../viewstate.js';
import { go, replace, paths } from '../router.js';
import { fetchRecipeFromUrl, parseRecipeFromHtml, extractRecipeFromPhotos, processPDFBulkImport } from '../extract.js';
import { translateError } from '../messages.js';
import { listState } from '../viewstate.js';
import { downscale } from '../photo.js';
import { motif } from '../art.js';
import { recipeForm } from './form.js';

const PDFJS = 'https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.min.js';

// A new recipe goes into the collection you were looking at.
function currentFolderId() {
    return state.folders.some(f => f.id === listState.filter) ? listState.filter : '';
}

// Reading can take a while. If you moved on in the meantime, the recipe is
// saved, but you stay where you are.
let visit = null;

function save(data, from = visit) {
    if (!data?.title || !(data.ingredients?.length || data.instructions?.length)) {
        throw new Error('No recipe found');
    }
    const recipe = addRecipe({ ...data, folderId: data.folderId || currentFolderId() });
    if (from !== visit) {
        toast(`“${recipe.title}” added`, { action: 'Open', onAction: () => go(paths.recipe(recipe.id)), duration: 8000 });
        return;
    }
    // Replace the add screen, so "back" goes to the list and not to the form.
    replace(paths.recipe(recipe.id));
    toast('Recipe added', { action: 'Edit', onAction: () => go(paths.edit(recipe.id)) });
}

/** Is this page already in the book? Compares without tracking codes and slashes. */
export function sameSource(a, b) {
    const key = value => { try { const u = new URL(value); return `${u.hostname.replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`.toLowerCase(); } catch { return null; } };
    return key(a) !== null && key(a) === key(b);
}

/** What did someone put in the box: a link, or the text of a recipe? */
export function readInput(text) {
    const value = String(text || '').trim();
    const links = value.match(/https?:\/\/[^\s<>"]+/g) || [];
    const rest = value.replace(/https?:\/\/[^\s<>"]+/g, '').trim();
    // Apps share "Look at this recipe! https://...": short text around one link is still a link.
    if (links.length > 0 && rest.split(/\s+/).length < 40 && rest.split('\n').filter(line => line.trim()).length < 5) return { kind: 'link', url: safeUrl(links[0].replace(/[.,)]+$/, '')) };
    if (!/\s/.test(value) && /^[\w-]+(\.[\w-]+)+(\/\S*)?$/.test(value)) return { kind: 'link', url: safeUrl(`https://${value}`) };
    return value ? { kind: 'text', text: value, source: links[0] || '' } : { kind: 'empty' };
}

/** Button that locks while working and changes its label. */
function busyButton(label, busyLabel, task) {
    const button = h('button', { class: 'btn btn-primary btn-big', type: 'button' }, label);
    button.addEventListener('click', async () => {
        if (button.disabled) return;
        button.disabled = true;
        button.textContent = busyLabel;
        try {
            await task();
        } catch (error) {
            toast(translateError(error), { tone: 'error', duration: 7000 });
        } finally {
            button.disabled = false;
            button.textContent = label;
        }
    });
    return button;
}

function keyNotice(text) {
    return h('p', { class: 'notice' }, text, ' ',
        h('a', { href: `#/${paths.settings}`, onclick: e => { e.preventDefault(); go(paths.settings); } }, 'Go to settings'));
}

function loadPdfJs() {
    if (window.pdfjsLib) return Promise.resolve();
    return new Promise((resolve, reject) => {
        const script = h('script', { src: PDFJS });
        script.onload = resolve;
        script.onerror = () => reject(new Error('PDF library not loaded'));
        document.head.appendChild(script);
    });
}

// --- The ways ---

function linkOrText(initial) {
    const input = h('textarea', {
        id: 'add-box', class: 'input add-box', rows: 4, autocomplete: 'off', autocapitalize: 'off', spellcheck: 'false',
        'aria-label': 'Link or text of a recipe', placeholder: 'Paste a link, or the text of a recipe',
    });
    input.value = initial || '';
    const hint = h('p', { class: 'field-hint', role: 'status' });

    const button = busyButton('Get recipe', 'Reading the recipe…', async () => {
        const from = visit;
        const found = readInput(input.value);
        if (found.kind === 'empty') { toast('Paste a link or a recipe first', { tone: 'error' }); input.focus(); return; }
        if (found.kind === 'link') {
            if (!found.url) { toast('This link is not complete. Copy it again from the address bar.', { tone: 'error' }); input.focus(); return; }
            // Opening the app from a shared link: the API key may still be on its way.
            await settingsReady();
            const known = state.recipes.find(recipe => sameSource(recipe.source, found.url));
            if (known && !(await confirmDialog({
                title: 'You already have this one', body: `“${known.title}” comes from the same page. Add it a second time?`,
                confirmLabel: 'Add again', cancelLabel: 'Open mine',
            }))) { replace(paths.recipe(known.id)); return; }
            save(await fetchRecipeFromUrl(found.url), from);
        } else {
            await settingsReady();
            save(await parseRecipeFromHtml(found.text, found.source), from);
        }
    });

    const refresh = () => {
        const found = readInput(input.value);
        const noKey = !state.settings.apiKey;
        hint.textContent = found.kind === 'link' ? (noKey ? 'A link. Without an API key this works on sites that publish their recipe in a structured way.' : 'A link. The app fetches the page and keeps only the recipe.')
            : found.kind === 'text' ? (noKey ? 'Text. Without an API key it is split up by guesswork, so check the result.' : 'Text. The app sorts out the ingredients and the steps.')
            : '';
    };
    input.addEventListener('input', refresh);
    input.addEventListener('keydown', e => {
        if (e.key === 'Enter' && !e.shiftKey && readInput(input.value).kind === 'link') { e.preventDefault(); button.click(); }
    });
    refresh();
    return [input, hint, button];
}

function photoTab() {
    let photos = [];
    const previews = h('div', { class: 'photos' });
    const picker = attrs => {
        const input = h('input', { type: 'file', accept: 'image/*', hidden: true, ...attrs });
        input.addEventListener('change', async () => {
            for (const file of input.files) {
                try { photos.push(await downscale(file)); } catch (error) { toast(error.message, { tone: 'error' }); }
            }
            input.value = '';
            renderPreviews();
        });
        return input;
    };
    const cameraInput = picker({ capture: 'environment' });
    const libraryInput = picker({ multiple: true });
    const button = busyButton('Read recipe', 'Reading recipe…', async () => {
        if (photos.length === 0) { toast('Add a photo first', { tone: 'error' }); return; }
        const from = visit;
        save(await extractRecipeFromPhotos(photos), from);
    });

    function renderPreviews() {
        replaceChildren(previews, photos.map((photo, index) => h('div', { class: 'photo' },
            h('img', { src: photo.base64, alt: `Photo ${index + 1}` }),
            h('button', {
                class: 'photo-remove', type: 'button', 'aria-label': `Remove photo ${index + 1}`,
                onclick: () => { photos = photos.filter((_, i) => i !== index); renderPreviews(); },
            }, icon('close')),
        )));
        button.hidden = photos.length === 0;
    }
    renderPreviews();

    if (!state.settings.apiKey) return [keyNotice('Reading photos needs a Claude API key.')];
    return [
        h('p', { class: 'muted' }, 'Photograph a recipe from a book or magazine. Several pages of the same recipe are fine.'),
        h('div', { class: 'button-row' },
            h('button', { class: 'btn', type: 'button', onclick: () => cameraInput.click() }, icon('camera'), 'Take photo'),
            h('button', { class: 'btn', type: 'button', onclick: () => libraryInput.click() }, 'Choose from photos'),
        ),
        cameraInput, libraryInput, previews, button,
    ];
}

let openForm = null; // the form to type a recipe in, while it is open

function manualTab(show) {
    openForm = recipeForm({
        defaultFolderId: currentFolderId(),
        saveLabel: 'Save recipe',
        onSave: data => save(data),
        onCancel: () => show(null),
    });
    return [openForm];
}

function pdfTab() {
    if (!state.settings.apiKey) return [keyNotice('Reading a PDF needs a Claude API key.')];

    let found = [];
    const input = h('input', { type: 'file', accept: 'application/pdf', hidden: true });
    const status = h('p', { class: 'form-status', role: 'status' });
    const results = h('div');
    const choose = h('button', { class: 'btn btn-big', type: 'button', onclick: () => input.click() }, 'Choose a PDF');

    function renderResults() {
        if (found.length === 0) { replaceChildren(results); return; }
        const selected = () => found.filter(item => item.on);
        const importButton = h('button', { class: 'btn btn-primary btn-big', type: 'button' });
        const refresh = () => {
            const n = selected().length;
            importButton.textContent = `Add ${plural(n, 'recipe')}`;
            importButton.disabled = n === 0;
        };
        importButton.addEventListener('click', () => {
            const folderId = currentFolderId();
            selected().forEach(item => addRecipe({ ...item.recipe, folderId }));
            const n = selected().length;
            replace(paths.home);
            toast(`${plural(n, 'recipe')} added`);
        });
        replaceChildren(results,
            h('ul', { class: 'tick-list' }, found.map(item => {
                const row = h('button', { class: 'tick-row', type: 'button', role: 'checkbox', 'aria-checked': 'true' },
                    h('span', { class: 'checkbox is-on' }, icon('check')),
                    h('span', { class: 'tick-text' }, item.recipe.title),
                );
                row.addEventListener('click', () => {
                    item.on = !item.on;
                    row.setAttribute('aria-checked', String(item.on));
                    row.classList.toggle('is-off', !item.on);
                    row.querySelector('.checkbox').classList.toggle('is-on', item.on);
                    refresh();
                });
                return h('li', null, row);
            })),
            importButton,
        );
        refresh();
    }

    input.addEventListener('change', async () => {
        const file = input.files[0];
        input.value = '';
        if (!file) return;
        choose.disabled = true;
        found = [];
        renderResults();
        try {
            status.textContent = 'Loading PDF reader…';
            await loadPdfJs();
            const recipes = await processPDFBulkImport(file, (phase, done, total) => {
                status.textContent = phase === 'reading'
                    ? `Reading page ${done} of ${total}…`
                    : `Looking for recipes, part ${Math.max(done, 1)} of ${total}…`;
            });
            found = recipes.map(recipe => ({ recipe, on: true }));
            status.textContent = found.length === 0
                ? 'No recipes found in this PDF.'
                : `Found ${found.length} ${found.length === 1 ? 'recipe' : 'recipes'} in ${file.name}.`;
            renderResults();
        } catch (error) {
            status.textContent = translateError(error);
        } finally {
            choose.disabled = false;
        }
    });

    return [
        h('p', { class: 'muted' }, 'Read in a whole cookbook in one go. This can take a few minutes.'),
        choose, input, status, results,
    ];
}

const WAYS = [
    ['photo', 'From a photo', 'A cookbook page or a handwritten card', 'egg', '#8fc4f5', photoTab],
    ['pdf', 'From a PDF', 'A whole cookbook in one go', 'cheese', '#ffb6bf', pdfTab],
    ['manual', 'Type it in', 'Your own dish, from your head', 'carrot', '#bfe6cb', manualTab],
];

/** shared: a link or text that another app passed on. */
export function mountAdd(container, shared = null) {
    const body = h('div', { class: 'add-body' });
    let way = null;
    const self = visit = {};

    function show(key) {
        openForm?.leave();
        openForm = null;
        way = key;
        const chosen = WAYS.find(([id]) => id === key);
        if (chosen) {
            replaceChildren(body,
                h('button', { class: 'btn btn-quiet add-back', type: 'button', onclick: () => show(null) }, icon('back'), 'Other ways'),
                h('h2', null, chosen[1]),
                h('div', { class: 'panel' }, chosen[5](show)));
        } else {
            replaceChildren(body,
                h('div', { class: 'panel' }, linkOrText(shared),
                    !state.settings.apiKey && keyNotice('With a Claude API key the app reads any site, photos and PDFs, and converts cups to grams per ingredient.')),
                h('ul', { class: 'ways' }, WAYS.map(([id, label, text, art, colour]) => {
                    const button = h('button', { class: 'way', type: 'button', dataset: { way: id }, onclick: () => show(id) },
                        motif(art, 'way-art'), h('span', { class: 'way-label' }, label), h('span', { class: 'way-text' }, text));
                    button.style.setProperty('--paper', colour);
                    return h('li', null, button);
                })));
        }
        window.scrollTo(0, 0);
    }

    replaceChildren(container, h('div', { class: 'page page-narrow' },
        h('h1', { class: 'page-title' }, 'Add a recipe'),
        body,
    ));
    // Halfway typing a recipe when you left? Then that is where you want to be.
    show(!shared && getDraft('new') ? 'manual' : null);
    // Shared from another app: you already said what you want.
    if (shared) queueMicrotask(() => body.querySelector('.btn-primary')?.click());

    // If the API key arrives while this screen is open, the notice disappears.
    // Not while typing: the text would be gone.
    let hadKey = !!state.settings.apiKey;
    const stop = on('settings', () => {
        const hasKey = !!state.settings.apiKey;
        const box = body.querySelector('#add-box');
        if (hasKey !== hadKey && way !== 'manual' && !box?.value) show(way);
        hadKey = hasKey;
    });
    return {
        destroy() {
            stop();
            openForm?.leave();
            openForm = null;
            if (visit === self) visit = null;
        },
    };
}
