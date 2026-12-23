// Startup, the frame around the screens, and switching between them.
//
// The recipe list is never torn down: search, filter and scroll position stay
// put while you look at a recipe. Cook mode lies on top of the recipe for the
// same reason.

import { h, icon, replaceChildren, toast, dismissToast, closeDialogs, calmMotion } from './dom.js';
import { isDemo } from './backend.js';
import { state, on, init as initStore, signIn, getRecipe, addRecipe, updateRecipe, currentModel } from './store.js';
import { start as startRouter, go, back, replace, paths } from './router.js';
import { config as extractConfig } from './extract.js';
import { installSprite, motif } from './art.js';
import { applyTheme } from './viewstate.js';
import { mountTimers } from './timers.js';
import { mountHome } from './views/home.js';
import { mountRecipe } from './views/recipe.js';
import { mountCook } from './views/cook.js';
import { mountAdd } from './views/add.js';
import { mountWeek } from './views/week.js';
import { mountSettings } from './views/settings.js';
import { mountShopping } from './views/shopping.js';
import { recipeForm } from './views/form.js';

const root = document.getElementById('app');
let frame = null;        // the elements of the app once signed in
let home = null;
let current = null;      // { destroy() } of the screen that is open
let currentKey = null;
let overlayView = null;  // cook mode, when it is open
let currentRoute = { name: 'home' };
let homeScroll = 0;
let shared = null;       // a link or text another app shared with this one

extractConfig.apiKey = () => state.settings.apiKey;
extractConfig.model = () => currentModel();

// --- Sign-in screen ---

const POSTER = ['tomato', 'lemon', 'fish', 'garlic', 'aubergine', 'egg', 'carrot', 'mushroom', 'shrimp', 'avocado', 'cheese', 'chili', 'pumpkin', 'basil', 'strawberry', 'bread'];
const POSTER_PAPERS = ['#8fc4f5', '#ffb6bf', '#ffcb3d', '#4b1d55', '#bfe6cb', '#f0563f', '#2b57c8', '#1f7549'];

function tearDown() {
    home?.destroy();
    current?.destroy?.();
    overlayView?.destroy?.();
    frame = home = current = overlayView = currentKey = null;
    document.documentElement.classList.remove('is-cooking');
}

function renderLogin() {
    tearDown();
    const error = h('p', { class: 'form-status', role: 'alert' });
    const button = h('button', { class: 'btn btn-primary btn-big', type: 'button' }, 'Sign in with Google');
    button.addEventListener('click', async () => {
        button.disabled = true;
        error.textContent = '';
        try {
            await signIn();
        } catch (e) {
            const code = e?.code || '';
            error.textContent = code === 'auth/popup-blocked' ? 'The pop-up was blocked. Allow pop-ups for this site.'
                : code === 'auth/popup-closed-by-user' || code === 'auth/cancelled-popup-request' ? 'Sign-in cancelled.'
                : code === 'auth/network-request-failed' ? 'No connection. Try again.'
                : 'Sign-in failed. Try again.';
        } finally {
            button.disabled = false;
        }
    });
    document.title = 'Recipe Book';
    replaceChildren(root, h('main', { class: 'login' },
        h('div', { class: 'poster', 'aria-hidden': 'true' }, POSTER.map((id, i) => {
            const tile = motif(id, 'poster-tile');
            tile.style.background = POSTER_PAPERS[(i * 3 + Math.floor(i / 4)) % POSTER_PAPERS.length];
            return tile;
        })),
        h('div', { class: 'login-text' },
            h('h1', { class: 'login-title' }, 'Recipe Book'),
            h('p', null, 'Sign in to open your recipes. They are stored with your Google account.'),
            button,
            error,
            h('a', { class: 'quiet-link', href: './?demo' }, 'Look around in a demo kitchen'),
        ),
    ));
}

// --- The frame ---

const NAV = [
    { name: 'home', path: paths.home, label: 'Recipes', art: 'book' },
    { name: 'week', path: paths.week, label: 'Week', art: 'week' },
    { name: 'shopping', path: paths.shopping, label: 'Shopping', art: 'basket' },
    { name: 'add', path: paths.add, label: 'Add', art: 'plus' },
    { name: 'settings', path: paths.settings, label: 'Settings', art: 'settings' },
];

const follow = path => e => {
    if (e.metaKey || e.ctrlKey || e.shiftKey) return;
    e.preventDefault();
    go(path);
};

function renderFrame() {
    const badge = h('span', { class: 'nav-badge', hidden: true });
    const links = NAV.map(item => h('a', {
        class: `nav-link nav-${item.name}`, href: `#/${item.path}`, dataset: { nav: item.name },
        onclick: e => {
            // Tapping "Recipes" while you are there goes to the top, as in any app.
            if (currentRoute.name === item.name) { e.preventDefault(); scrollTo({ top: 0, behavior: calmMotion() ? 'auto' : 'smooth' }); return; }
            follow(item.path)(e);
        },
    }, icon(item.art), h('span', { class: 'nav-label' }, item.label), item.name === 'shopping' && badge));

    const homeEl = h('div', { class: 'screen screen-home' });
    const screenEl = h('div', { class: 'screen', hidden: true });
    const main = h('main', { class: 'main', tabindex: '-1' }, homeEl, screenEl);
    const overlay = h('section', { class: 'overlay', 'aria-label': 'Cooking', hidden: true });
    const nav = h('nav', { class: 'nav', 'aria-label': 'Main' },
        h('a', { class: 'brand', href: '#/', onclick: follow(paths.home) }, motif('tomato', 'brand-mark'), 'Recipe Book'),
        links,
    );
    replaceChildren(root,
        isDemo && h('aside', { class: 'demo-line' }, 'Demo, nothing is kept. ', !window.RECIPE_DEMO && h('a', { href: './' }, 'To the real app')),
        nav,
        main,
        overlay,
    );
    frame = { homeEl, screenEl, overlay, links, badge, main, nav };
    home = mountHome(homeEl);
    renderBadge();
}

function renderBadge() {
    if (!frame) return;
    const open = state.shopping.items.filter(item => !item.checked).length;
    frame.badge.textContent = open > 99 ? '99+' : open;
    frame.badge.hidden = open === 0;
    frame.links.find(link => link.dataset.nav === 'shopping').setAttribute('aria-label', open ? `Shopping, ${open} to get` : 'Shopping');
}

// --- Screens ---

function mountEdit(container, id) {
    const recipe = getRecipe(id);
    if (!recipe) {
        // Redirect after this screen change, not in the middle of it.
        queueMicrotask(() => replace(state.loaded ? paths.home : paths.recipe(id)));
        return {};
    }
    const done = () => back(paths.recipe(id));
    const form = recipeForm({
        recipe, draftKey: id, onCancel: done,
        onSave: (data, changed) => {
            if (!getRecipe(id)) {
                // Deleted on another device while you were typing. Your text matters more.
                const again = addRecipe({ ...recipe, ...data });
                replace(paths.recipe(again.id));
                toast('This recipe was deleted elsewhere. Your version is saved as a new one.', { duration: 7000 });
                return;
            }
            if (Object.keys(changed).length > 0) updateRecipe(id, changed);
            done();
        },
    });
    replaceChildren(container, h('div', { class: 'page page-narrow' }, h('h1', { class: 'page-title' }, 'Edit recipe'), form));
    // The cloud can be newer than the copy this form was filled from.
    const refresh = () => { const now = getRecipe(id); if (now) form.refresh(now); };
    const stop = [on('recipes', refresh), on('folders', refresh)];
    return { destroy() { stop.forEach(off => off()); form.leave(); } };
}

const TITLES = { home: 'Recipe Book', add: 'Add a recipe', settings: 'Settings', shopping: 'Shopping list', week: 'Week menu', edit: 'Edit recipe' };

function swap(route) {
    const { homeEl, screenEl, overlay, links, main } = frame;
    overlayView?.destroy?.();
    overlayView = null;
    const cooking = route.name === 'cook';
    overlay.hidden = !cooking;
    replaceChildren(overlay);
    // What lies under cook mode is out of reach for the keyboard too.
    frame.main.inert = frame.nav.inert = cooking;
    document.documentElement.classList.toggle('is-cooking', cooking);

    links.forEach(link => {
        const active = link.dataset.nav === route.name || (link.dataset.nav === 'home' && ['recipe', 'cook', 'edit'].includes(route.name));
        link.classList.toggle('is-active', active);
        if (active) link.setAttribute('aria-current', 'page'); else link.removeAttribute('aria-current');
    });
    document.title = getRecipe(route.id)?.title || TITLES[route.name] || TITLES.home;

    const name = cooking ? 'recipe' : route.name;
    const key = `${name}:${route.id || ''}`;
    if (key !== currentKey) {
        currentKey = key;
        current?.destroy?.();
        current = null;
        homeEl.hidden = name !== 'home';
        screenEl.hidden = name === 'home';
        replaceChildren(screenEl);
        if (name === 'recipe') current = mountRecipe(screenEl, route.id);
        else if (name === 'edit') current = mountEdit(screenEl, route.id);
        else if (name === 'add') { current = mountAdd(screenEl, shared); shared = null; }
        else if (name === 'settings') current = mountSettings(screenEl);
        else if (name === 'shopping') current = mountShopping(screenEl);
        else if (name === 'week') current = mountWeek(screenEl);
        window.scrollTo(0, name === 'home' ? homeScroll : 0);
        // Screen readers start reading at the new screen, not at the old button.
        if (!cooking) main.focus({ preventScroll: true });
    }
    if (cooking) overlayView = mountCook(overlay, route.id);
}

// The cover flies from the list to the recipe and back, where the browser can.
function visibleCover(id) {
    return [...document.querySelectorAll(`[data-cover="${CSS.escape(id)}"]`)].find(el => {
        const box = el.getBoundingClientRect();
        return box.width > 0 && box.bottom > 0 && box.top < innerHeight;
    });
}

function showRoute(route) {
    const from = currentRoute;
    // A toast belongs to the screen where it appeared. Now, not inside the
    // transition: that runs later and would take a new toast with it.
    dismissToast({ onRoute: true });
    closeDialogs();
    if (from.name === 'home' && frame && !frame.homeEl.hidden) homeScroll = window.scrollY;
    currentRoute = route;
    if (!state.user) return;
    if (!frame) { renderFrame(); swap(route); return; }

    const id = route.id && from.id ? null : route.id || from.id;
    if (!id || !document.startViewTransition || calmMotion() || document.hidden) { swap(route); return; }
    const start = visibleCover(id);
    if (start) start.style.viewTransitionName = 'cover';
    const change = document.startViewTransition(() => {
        if (start) start.style.viewTransitionName = '';
        swap(currentRoute);
        const end = start && visibleCover(id);
        if (end) end.style.viewTransitionName = 'cover';
    });
    change.ready.catch(() => {}); // skipped, for example by a quick second tap
    change.finished.catch(() => {}).finally(() => { const end = visibleCover(id); if (end) end.style.viewTransitionName = ''; });
}

// --- Startup ---

on('auth', user => {
    if (!user) { renderLogin(); return; }
    tearDown();
    showRoute(currentRoute);
});
on('shopping', renderBadge);
on('write-error', () => {
    toast('Could not save to the cloud. The change is only on this device.', { tone: 'error', duration: 7000 });
});

applyTheme();
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', applyTheme);
installSprite();
mountTimers(document.getElementById('timers'));
history.scrollRestoration = 'manual';

// Shared from another app (see share_target in the manifest).
const incoming = new URLSearchParams(location.search);
if (incoming.has('url') || incoming.has('text')) {
    shared = [incoming.get('url'), incoming.get('text')].filter(Boolean).join('\n');
    history.replaceState(null, '', `${location.pathname}#/${paths.add}`);
}

initStore().catch(error => {
    console.error('Starting failed', error);
    replaceChildren(root, h('main', { class: 'login' }, h('div', { class: 'login-text' },
        h('h1', { class: 'login-title' }, 'Recipe Book'),
        h('p', null, 'The app could not load completely. Check your connection.'),
        h('button', { class: 'btn btn-primary btn-big', type: 'button', onclick: () => location.reload() }, 'Try again'))));
});
startRouter(showRoute);

if ('serviceWorker' in navigator && location.protocol === 'https:' && !window.RECIPE_DEMO) {
    window.addEventListener('load', () => {
        navigator.serviceWorker.register('./sw.js').catch(error => console.warn('Service worker not registered', error));
    });
}
