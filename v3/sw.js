// Service worker for /v3/. Its own scope, so the older versions stay out of it.
//
// Network first, but not for long: on bad wifi in the kitchen or in a shop the
// copy on the device answers after 2.5 seconds. A new version is there the next
// time you open the app, without bumping version numbers.

const CACHE = 'recepten-v3';
const PATIENCE = 2500;
const LIBRARY = /^https:\/\/(www\.gstatic\.com\/firebasejs\/|cdnjs\.cloudflare\.com\/)/;
const SHELL = [
    './', './manifest.json', './css/app.css', './fonts/sansita-800.woff2', './fonts/hanken-grotesk.woff2', './icons/icon.svg',
    ...['aimatch', 'art', 'backend', 'catalog', 'covers', 'demo', 'dom', 'extract', 'firebase', 'main', 'messages', 'pantry', 'pdf', 'photo',
        'plan', 'quantity', 'router', 'shopping', 'steps', 'store', 'timers', 'viewstate'].map(name => `./js/${name}.js`),
    ...['adapt', 'add', 'cook', 'cover', 'form', 'home', 'ingredients', 'nook', 'recipe', 'settings', 'sheets', 'shopping', 'step', 'week'].map(name => `./js/views/${name}.js`),
];

self.addEventListener('install', event => {
    self.skipWaiting();
    // Fetch the whole app at once: after one visit every screen works offline.
    // 'reload' goes past the browser's own cache, so no old file slips in.
    event.waitUntil(caches.open(CACHE)
        .then(cache => cache.addAll(SHELL.map(url => new Request(url, { cache: 'reload' }))))
        .catch(error => console.warn('Not everything is stored for offline use', error)));
});

self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

async function store(request, response) {
    if (response.ok) (await caches.open(CACHE)).put(request, response.clone());
    return response;
}

async function fromCache(request) {
    const cache = await caches.open(CACHE);
    return await cache.match(request, { ignoreSearch: true })
        || (request.mode === 'navigate' ? cache.match('./', { ignoreSearch: true }) : undefined);
}

self.addEventListener('fetch', event => {
    const request = event.request;
    if (request.method !== 'GET') return;

    // Libraries carry their version in the address, so one copy is enough.
    if (LIBRARY.test(request.url)) {
        event.respondWith((async () => await fromCache(request) || store(request, await fetch(request)))());
        return;
    }
    // Firestore, the Claude API, prices and photos go straight to the network.
    if (new URL(request.url).origin !== self.location.origin) return;

    const network = fetch(request, { cache: 'no-cache' }).then(response => store(request, response));
    event.waitUntil(network.catch(() => {}));
    event.respondWith((async () => {
        const late = new Promise(resolve => setTimeout(resolve, PATIENCE, null));
        try {
            const quick = await Promise.race([network, late]);
            if (quick) return quick;
        } catch { /* offline: use the copy */ }
        return await fromCache(request) || network;
    })());
});
