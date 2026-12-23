// DOM helpers. Everything that comes from the user or the internet goes through
// textContent or setAttribute, never through innerHTML. That rules out injection.

/**
 * Create an element. h('button', { class: 'btn', onclick: fn }, 'Text', childNode)
 * Children: text, nodes, arrays, or null/false (skipped).
 */
export function h(tag, props, ...children) {
    const el = document.createElement(tag);
    if (props) {
        for (const [key, value] of Object.entries(props)) {
            if (value === null || value === undefined || value === false) continue;
            if (key === 'class') el.className = value;
            else if (key === 'dataset') Object.assign(el.dataset, value);
            else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2), value);
            else if (value === true) el.setAttribute(key, '');
            else el.setAttribute(key, String(value));
        }
    }
    append(el, children);
    return el;
}

function append(parent, child) {
    if (child === null || child === undefined || child === false) return;
    if (Array.isArray(child)) child.forEach(c => append(parent, c));
    else if (child instanceof Node) parent.appendChild(child);
    else parent.appendChild(document.createTextNode(String(child)));
}

export function clear(el) {
    while (el.firstChild) el.removeChild(el.firstChild);
    return el;
}

export function replaceChildren(el, ...children) {
    clear(el);
    append(el, children);
    return el;
}

// Fixed icons. These are constants from this file, so innerHTML is safe here.
const ICON_PATHS = {
    back: '<path d="M15 5l-7 7 7 7"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.5-3.5"/>',
    star: '<path d="M12 3.5l2.6 5.3 5.8.8-4.2 4.1 1 5.8-5.2-2.7-5.2 2.7 1-5.8L3.6 9.6l5.8-.8z"/>',
    more: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>',
    settings: '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.8 1.2V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3.1 14H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9c.3.6.9 1 1.5 1h.1a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
    close: '<path d="M6 6l12 12M18 6L6 18"/>',
    check: '<path d="M5 12.5l5 4.5 9-10"/>',
    edit: '<path d="M4 20h4L19 9l-4-4L4 16v4z"/><path d="M13.5 6.5l4 4"/>',
    trash: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
    folder: '<path d="M3 7a2 2 0 0 1 2-2h4l2 2.5h8a2 2 0 0 1 2 2V18a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>',
    share: '<path d="M12 15V4M8 8l4-4 4 4M5 13v6h14v-6"/>',
    print: '<path d="M7 9V4h10v5M7 17H4v-6h16v6h-3M7 14h10v6H7z"/>',
    refresh: '<path d="M20 11a8 8 0 1 0-2.3 6.3M20 5v6h-6"/>',
    copy: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V6a2 2 0 0 1 2-2h9"/>',
    cart: '<path d="M3 4h2.5l2.2 11h10.6l1.7-8H6.4"/><circle cx="9.5" cy="19" r="1.3"/><circle cx="17" cy="19" r="1.3"/>',
    list: '<path d="M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01"/>',
    link: '<path d="M10 14a4 4 0 0 0 5.7 0l3-3a4 4 0 0 0-5.7-5.7l-1 1M14 10a4 4 0 0 0-5.7 0l-3 3a4 4 0 0 0 5.7 5.7l1-1"/>',
    camera: '<path d="M4 8h3l1.5-2.5h7L17 8h3v11H4z"/><circle cx="12" cy="13" r="3.5"/>',
    up: '<path d="M6 15l6-6 6 6"/>',
    down: '<path d="M6 9l6 6 6-6"/>',
    chevron: '<path d="M9 5l7 7-7 7"/>',
    book: '<path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5zM4 20.5A2.5 2.5 0 0 0 6.5 21H20"/>',
    week: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    basket: '<path d="M3 10h18l-2 9.5a1.5 1.5 0 0 1-1.5 1.2h-11A1.5 1.5 0 0 1 5 19.5zM8 10l3-6M16 10l-3-6"/>',
    timer: '<circle cx="12" cy="13.5" r="7.5"/><path d="M12 9.5v4l2.5 1.5M9.5 2.5h5"/>',
    shuffle: '<path d="M4 7h3.5c4 0 5 10 9 10H20M4 17h3.5c1.4 0 2.4-1.2 3.2-2.7M13.3 9.7C14.1 8.2 15.1 7 16.5 7H20M17.5 4.5L20 7l-2.5 2.5M17.5 14.5L20 17l-2.5 2.5"/>',
    wand: '<path d="M5 19L15.5 8.5M14 7l3 3M18 3v4M16 5h4M6 5v3M4.5 6.5h3M19 14v3M17.5 15.5h3"/>',
    text: '<path d="M5 6h14M5 11h14M5 16h8"/>',
    file: '<path d="M6 3h8l5 5v13H6zM14 3v5h5"/>',
    pause: '<path d="M8.5 5v14M15.5 5v14"/>',
    play: '<path d="M7 4.5l12 7.5-12 7.5z"/>',
    minus: '<path d="M5 12h14"/>',
    out: '<path d="M7 17L17 7M9 7h8v8"/>',
    pot: '<path d="M4 10h16v5a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5zM2 10h20M9 6V4M15 6V4"/>',
};

export function icon(name, { filled = false } = {}) {
    const span = document.createElement('span');
    span.className = 'icon';
    span.setAttribute('aria-hidden', 'true');
    span.innerHTML = `<svg viewBox="0 0 24 24" fill="${filled ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICON_PATHS[name] || ''}</svg>`;
    return span;
}

// --- Toast at the bottom. One at a time, does not cover the content. ---

let toastTimer = null;
let toastStays = false;

/** onRoute: the screen changes. A toast that says it stays survives that once. */
export function dismissToast({ onRoute = false } = {}) {
    const host = document.getElementById('toast');
    if (!host) return;
    if (onRoute && toastStays) { toastStays = false; return; }
    clearTimeout(toastTimer);
    host.hidden = true;
    clear(host);
}

export function toast(message, { action, onAction, tone = 'neutral', duration = 3200, stay = false } = {}) {
    const host = document.getElementById('toast');
    if (!host) return;
    clearTimeout(toastTimer);
    toastStays = stay;
    const dismiss = () => dismissToast();
    host.onclick = e => { if (!e.target.closest('.toast-action')) dismiss(); };
    replaceChildren(host,
        h('span', { class: 'toast-text' }, message),
        action && h('button', {
            class: 'toast-action', type: 'button',
            onclick: () => { dismiss(); onAction?.(); },
        }, action),
    );
    host.dataset.tone = tone;
    host.hidden = false;
    toastTimer = setTimeout(dismiss, action ? Math.max(duration, 6000) : duration);
}

// --- Dialogs built on <dialog>: the browser handles Escape and focus. ---

export function openDialog(content, { className = '' } = {}) {
    const dialog = h('dialog', { class: `dialog ${className}`.trim() }, h('div', { class: 'dialog-in' }, content));
    document.body.appendChild(dialog);
    // A tap next to the dialog closes it. Not when the press began inside, for
    // example while selecting text in a field.
    let pressedOutside = false;
    dialog.addEventListener('pointerdown', e => { pressedOutside = e.target === dialog; });
    dialog.addEventListener('click', e => { if (e.target === dialog && pressedOutside) dialog.close(); });
    dialog.addEventListener('close', () => dialog.remove());
    dialog.showModal();
    return dialog;
}

/** The screen changes: a dialog about the old one closes with it. Not a ringing timer. */
export function closeDialogs() {
    document.querySelectorAll('dialog[open]:not(.dialog-ring)').forEach(dialog => dialog.close('route'));
}

export function confirmDialog({ title, body, confirmLabel = 'OK', cancelLabel = 'Cancel', danger = false }) {
    return new Promise(resolve => {
        let result = false;
        const dialog = openDialog([
            h('h2', { class: 'dialog-title' }, title),
            body && h('p', { class: 'dialog-body' }, body),
            h('div', { class: 'dialog-actions' },
                h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, cancelLabel),
                h('button', {
                    class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, type: 'button', autofocus: true,
                    onclick: () => { result = true; dialog.close(); },
                }, confirmLabel),
            ),
        ]);
        dialog.addEventListener('close', () => resolve(result));
    });
}

export function promptDialog({ title, label, value = '', confirmLabel = 'Save', placeholder = '' }) {
    return new Promise(resolve => {
        let result = null;
        const input = h('input', { class: 'input', type: 'text', value, placeholder, 'aria-label': label || title });
        const form = h('form', {
            method: 'dialog',
            onsubmit: e => { e.preventDefault(); result = input.value.trim(); dialog.close(); },
        },
            h('h2', { class: 'dialog-title' }, title),
            label && h('label', { class: 'field-label' }, label),
            input,
            h('div', { class: 'dialog-actions' },
                h('button', { class: 'btn', type: 'button', onclick: () => dialog.close() }, 'Cancel'),
                h('button', { class: 'btn btn-primary', type: 'submit' }, confirmLabel),
            ),
        );
        const dialog = openDialog(form);
        input.focus();
        input.select();
        dialog.addEventListener('close', () => resolve(result || null));
    });
}

/** Menu of actions. items: [{ label, icon, danger, checked, onSelect }] */
export function actionSheet(title, items) {
    const dialog = openDialog([
        title && h('h2', { class: 'dialog-title' }, title),
        h('div', { class: 'sheet-list', role: 'menu' },
            items.filter(Boolean).map(item => h('button', {
                class: `sheet-item${item.danger ? ' is-danger' : ''}`, type: 'button', role: 'menuitem',
                onclick: () => { dialog.close(); item.onSelect?.(); },
            },
                item.icon && icon(item.icon),
                h('span', { class: 'sheet-label' }, item.label),
                item.checked && icon('check'),
            )),
        ),
    ], { className: 'dialog-sheet dialog-menu' });
    return dialog;
}

/** Only http(s) links become clickable. No javascript: urls. */
export function safeUrl(value) {
    try {
        const url = new URL(String(value));
        return url.protocol === 'http:' || url.protocol === 'https:' ? url.href : null;
    } catch {
        return null;
    }
}

export function hostName(value) {
    try { return new URL(String(value)).hostname.replace(/^www\./, ''); } catch { return String(value || ''); }
}

/** Only pictures: links, and your own photo stored in the recipe. */
export function safeImage(value) {
    const text = String(value || '');
    return /^data:image\/(?:jpeg|png|webp);base64,/.test(text) ? text : safeUrl(text);
}

export const plural = (n, one, many = `${one}s`) => (n === 1 ? `1 ${one}` : `${n} ${many}`);

export const calmMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
