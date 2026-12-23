// The recipe form. Used for editing and for typing a recipe in.

import { h, toast, confirmDialog } from '../dom.js';
import { state } from '../store.js';
import { getDraft, setDraft } from '../viewstate.js';
import { go, paths } from '../router.js';

const lines = text => text.split('\n').map(line => line.trim()).filter(Boolean);

/**
 * @param recipe   existing recipe, or {} for a new recipe
 * @param draftKey name under which unsaved typing is kept
 * @param onSave   receives all fields, and the ones that changed
 * @param onCancel called on cancel
 */
export function recipeForm({ recipe = {}, defaultFolderId = '', draftKey = 'new', saveLabel = 'Save', onSave, onCancel }) {
    let dirty = false;
    const field = (label, control, hint) => h('label', { class: 'field' },
        h('span', { class: 'field-label' }, label),
        control,
        hint && (typeof hint === 'string' ? h('span', { class: 'field-hint' }, hint) : hint),
    );

    const text = (name, attrs) => h('input', { class: 'input', type: 'text', name, autocomplete: 'off', ...attrs });
    const title = text('title', { required: true });
    const servings = text('servings', { placeholder: '4 servings' });
    const folder = h('select', { class: 'input', name: 'folder' });
    const ingredients = h('textarea', { class: 'input', name: 'ingredients', rows: 9, placeholder: '400 g spaghetti\n150 g guanciale\n4 eggs' });
    const instructions = h('textarea', { class: 'input', name: 'instructions', rows: 9, placeholder: 'Cook the pasta.\nFry the guanciale until crisp.' });
    const notes = h('textarea', { class: 'input', name: 'notes', rows: 3 });
    const source = text('source', { type: 'url', placeholder: 'https://', inputmode: 'url' });
    const image = text('image', { type: 'url', placeholder: 'https://', inputmode: 'url' });
    const imageHint = h('span', { class: 'field-hint' });

    const controls = { title, servings, folderId: folder, ingredients, instructions, notes, source, image };
    const values = () => Object.fromEntries(Object.entries(controls).map(([key, control]) => [key, control.value]));
    let base = {};          // the values this form was filled with
    let ownPhoto = false;

    function fill(from) {
        // Your own photo is long data, not a link: keep it out of the field.
        ownPhoto = /^data:/.test(from.image || '') || !!from.photoStripped;
        imageHint.textContent = ownPhoto ? 'This recipe has your own photo. A link here replaces it.' : 'Link to a photo. Without one the recipe gets a drawn cover.';
        const folderId = from.folderId ?? defaultFolderId;
        folder.replaceChildren(h('option', { value: '' }, 'No collection'), ...state.folders.map(f => h('option', { value: f.id }, f.name)));
        // Not loaded yet, or gone: keep it as it is until someone chooses.
        if (folderId && !state.folders.some(f => f.id === folderId)) folder.append(h('option', { value: folderId }, 'Its current collection'));
        const now = {
            title: from.title || '', servings: from.servings || '', folderId,
            ingredients: (from.ingredients || []).join('\n'), instructions: (from.instructions || []).join('\n'),
            notes: from.notes || '', source: from.source || '', image: ownPhoto ? '' : from.image || '',
        };
        for (const [key, control] of Object.entries(controls)) control.value = now[key];
        base = values();
    }
    fill(recipe);

    const parsed = () => ({
        title: title.value.trim(),
        servings: servings.value.trim(),
        folderId: folder.value,
        ingredients: lines(ingredients.value),
        // Step numbering does not belong in the text; the app adds it itself.
        instructions: lines(instructions.value).map(step => step.replace(/^(?:(?:step|stap)\s*)?\d+[.):]\s+/i, '')),
        notes: notes.value.trim(),
        source: source.value.trim(),
        image: image.value.trim() || (ownPhoto ? latest.image || '' : ''),
    });

    // What you typed and did not save survives a tap on another tab, and a
    // phone that throws the page away.
    const keepDraft = () => setDraft(draftKey, dirty ? { base, values: values() } : null);
    const restored = h('p', { class: 'notice', hidden: true }, 'Your unsaved changes are back. ', h('button', {
        class: 'link-btn', type: 'button',
        onclick: () => { dirty = false; keepDraft(); restored.hidden = true; fill(latest); },
    }, 'Throw them away'));
    let latest = recipe;
    const draft = getDraft(draftKey);
    if (draft?.values && draft.base) {
        for (const [key, control] of Object.entries(controls)) {
            const typed = draft.values[key];
            if (typeof typed !== 'string' || typed === draft.base[key]) continue;
            const before = control.value;
            control.value = typed;
            if (control === folder && folder.value !== typed) folder.value = before; // that collection is gone
        }
        dirty = JSON.stringify(values()) !== JSON.stringify(base);
        restored.hidden = !dirty;
    }

    const form = h('form', {
        class: 'form', novalidate: true,
        oninput: () => { dirty = true; keepDraft(); },
        onsubmit: e => {
            e.preventDefault();
            const data = parsed();
            if (!data.title) { toast('Give the recipe a title', { tone: 'error' }); title.focus(); return; }
            if (data.ingredients.length === 0 && data.instructions.length === 0) {
                toast('Add ingredients or a method', { tone: 'error' });
                ingredients.focus();
                return;
            }
            dirty = false;
            keepDraft();
            // Only what you changed: the rest may be newer on another device.
            const now = values();
            const changed = Object.fromEntries(Object.entries(data).filter(([key]) => now[key] !== base[key]));
            onSave(data, changed);
        },
    },
        restored,
        field('Title', title),
        h('div', { class: 'field-row' },
            field('Servings', servings),
            field('Collection', folder),
        ),
        field('Ingredients', ingredients, 'One per line. A line that ends with a colon becomes a heading.'),
        field('Method', instructions, 'One step per line. Times such as “20 minutes” become timers.'),
        field('Notes', notes),
        field('Source', source),
        field('Image', image, imageHint),
        h('div', { class: 'form-actions' },
            h('button', {
                class: 'btn', type: 'button',
                onclick: async () => {
                    if (dirty && !(await confirmDialog({
                        title: 'Discard changes?', confirmLabel: 'Discard', cancelLabel: 'Keep editing', danger: true,
                    }))) return;
                    dirty = false;
                    keepDraft();
                    onCancel();
                },
            }, 'Cancel'),
            h('button', { class: 'btn btn-primary', type: 'submit' }, saveLabel),
        ),
    );
    /** A newer version came in. Untouched forms follow it. */
    form.refresh = fresh => {
        latest = fresh;
        if (!dirty) fill(fresh);
    };
    /** The screen closes. */
    form.leave = () => {
        if (!dirty) return;
        toast('Your changes are not saved yet', { action: 'Go back', onAction: () => go(draftKey === 'new' ? paths.add : paths.edit(draftKey)), duration: 8000 });
    };
    return form;
}
