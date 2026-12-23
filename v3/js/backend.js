// Picks where the data lives. `?demo` in the address gives a filled recipe book
// in memory: to try things out, to show it to a group, and for the tests. It
// never touches Firebase, so nothing in it can reach a real account.

export const isDemo = new URLSearchParams(location.search).has('demo') || !!window.RECIPE_DEMO;

// Filled by loadBackend(). Not a top-level await: Safari has had trouble with
// modules that wait while several others import them.
export let backend = null;
export async function loadBackend() {
    ({ backend } = await (isDemo ? import('./demo.js') : import('./firebase.js')));
}
