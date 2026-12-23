// Composes a cover for a recipe: flat paper colours, one cut-out shape, and
// the drawings of what is in the dish. The same recipe always gets the same
// cover, on every device, without storing anything.

import { coverArt } from './pantry.js';

// ink: what text on this colour looks like. shapes: papers that look good cut
// out and laid on top of this one.
export const PAPERS = {
    tomato: { bg: '#f0563f', shapes: ['lemon', 'pink', 'aubergine', 'cream'], ink: '#2a0f2b' },
    lemon: { bg: '#ffcb3d', shapes: ['orange', 'cream', 'pink', 'leaf'], ink: '#2a0f2b' },
    leaf: { bg: '#1f7549', shapes: ['mint', 'lemon', 'pink', 'sky'], ink: '#ffffff' },
    aubergine: { bg: '#4b1d55', shapes: ['pink', 'lemon', 'tomato', 'sky'], ink: '#ffffff' },
    sky: { bg: '#8fc4f5', shapes: ['cream', 'cobalt', 'pink', 'lemon'], ink: '#2a0f2b' },
    pink: { bg: '#ffb6bf', shapes: ['tomato', 'cream', 'aubergine', 'lemon'], ink: '#2a0f2b' },
    orange: { bg: '#ff9442', shapes: ['aubergine', 'lemon', 'cream', 'pink'], ink: '#2a0f2b' },
    mint: { bg: '#bfe6cb', shapes: ['leaf', 'cream', 'lemon', 'pink'], ink: '#2a0f2b' },
    cobalt: { bg: '#2b57c8', shapes: ['pink', 'sky', 'lemon', 'mint'], ink: '#ffffff' },
};
const CREAM = '#fff1d8';

// Papers each drawing stands out on.
const GOOD_ON = {
    tomato: 'sky pink mint lemon', lemon: 'cobalt sky pink leaf', lime: 'pink aubergine cobalt orange', orange: 'sky cobalt aubergine mint',
    garlic: 'aubergine leaf cobalt tomato', onion: 'lemon mint sky orange', carrot: 'sky mint cobalt pink', chili: 'mint sky lemon pink',
    pepper: 'cobalt aubergine sky pink', mushroom: 'leaf mint pink sky', egg: 'sky pink cobalt tomato', fish: 'pink lemon orange mint',
    shrimp: 'cobalt mint aubergine sky', chicken: 'leaf sky mint pink', steak: 'mint lemon sky leaf', bacon: 'sky lemon mint leaf',
    cheese: 'cobalt tomato aubergine sky', pasta: 'tomato cobalt aubergine leaf', rice: 'tomato pink lemon orange', bread: 'cobalt leaf sky pink',
    basil: 'pink lemon orange tomato', thyme: 'pink lemon orange sky', greens: 'pink lemon orange sky', avocado: 'pink orange lemon tomato',
    aubergine: 'lemon mint pink orange', cucumber: 'pink orange cobalt lemon', broccoli: 'pink lemon orange sky', potato: 'aubergine cobalt leaf sky',
    corn: 'cobalt sky pink aubergine', pumpkin: 'sky aubergine cobalt mint', peas: 'pink lemon orange sky', leek: 'pink cobalt orange tomato',
    ginger: 'leaf cobalt aubergine sky', coconut: 'sky pink leaf mint', banana: 'cobalt sky pink leaf', apple: 'sky mint pink lemon',
    strawberry: 'sky mint pink lemon', berries: 'pink lemon orange mint', peach: 'cobalt sky leaf mint', chocolate: 'pink sky lemon mint',
    nuts: 'leaf sky mint cobalt', milk: 'tomato leaf cobalt aubergine', butter: 'cobalt tomato leaf pink', wheat: 'cobalt leaf tomato aubergine',
    olive: 'lemon pink orange mint', beet: 'lemon mint sky orange', beans: 'leaf sky cobalt mint', tofu: 'leaf aubergine tomato cobalt',
    yoghurt: 'cobalt leaf lemon mint', bottle: 'pink lemon orange sky', honey: 'cobalt leaf sky pink', spice: 'sky mint cobalt leaf',
    pot: 'sky mint lemon leaf', soup: 'pink lemon tomato orange', cake: 'sky leaf cobalt mint', cookie: 'sky mint pink cobalt',
    pizza: 'leaf cobalt sky aubergine', burger: 'sky pink cobalt mint', wrap: 'cobalt leaf sky pink', spoon: 'sky leaf mint cobalt',
};

function hash(text) {
    let value = 2166136261;
    for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
    return value >>> 0;
}

// Shapes and places on a 300 x 300 sheet. a: the lead, b and c: the others.
// [which, centre x, centre y, size, rotation]
// In a wide header the cover may spill over its edges, so shapes that reach the
// edge end in a slope there instead of a straight cut.
const SHAPES = [
    '<circle cx="168" cy="158" r="112"/>',
    '<path d="M-70 322 C-52 250 -36 216 -10 190 C50 130 90 220 150 180 C210 140 240 210 310 150 C330 136 344 230 354 322Z"/>',
    '<path d="M60 310 V150 C60 90 100 52 152 52 C204 52 244 90 244 150 V310Z"/>',
    '<path d="M36 128 C20 62 98 22 154 42 C206 14 290 60 270 128 C304 188 250 268 184 256 C128 288 44 262 48 200 C16 184 20 150 36 128Z"/>',
    '<path d="M-2 -10 H190 L96 310 H-68Z"/>',
    '<path d="M-66 322 C-52 250 -36 214 -10 214 H310 C332 214 346 260 354 322Z"/>',
];
const LAYOUTS = [
    { shape: 0, items: [['a', 166, 160, 210, -10], ['b', 52, 62, 84, 16], ['c', 252, 252, 82, -18]] },
    { shape: 3, items: [['a', 118, 128, 188, -12], ['b', 216, 214, 128, 14], ['c', 246, 66, 74, 20]] },
    { shape: 2, items: [['a', 152, 168, 184, 0], ['b', 48, 226, 92, -16], ['b', 256, 226, 92, 16], ['c', 48, 62, 66, -10], ['c', 256, 62, 66, 10]] },
    { shape: 1, items: [['b', 72, 92, 104, -14], ['a', 184, 178, 206, 10], ['c', 58, 244, 84, 18]] },
    { shape: 4, items: [['a', 92, 176, 178, 8], ['b', 222, 104, 134, -10], ['c', 236, 238, 88, 14]] },
    { shape: 5, items: [['a', 150, 142, 196, 6], ['c', 44, 236, 82, -14], ['b', 254, 232, 100, 12]] },
    { shape: null, items: [['a', 70, 74, 112, -16], ['b', 186, 62, 86, 14], ['a', 262, 150, 104, 24], ['c', 150, 156, 74, -8], ['b', 48, 196, 86, 30], ['a', 160, 246, 116, -26], ['c', 262, 262, 74, 12]] },
];

const isGood = (art, paper) => (paper === 'cream' ? !['garlic', 'egg', 'milk', 'tofu', 'rice', 'bacon'].includes(art) : (GOOD_ON[art] || '').includes(paper));

/** The parts of a cover, as plain data: { paper, shape, art, layout }. */
export function compose(recipe) {
    const art = coverArt(recipe, 3);
    const seed = hash(String(recipe.id || recipe.title || ''));
    // The lead has to stand out most, then the others.
    const fit = paper => art.reduce((sum, name, i) => sum + (isGood(name, paper) ? [4, 2, 1][i] : 0), 0);
    const best = names => {
        const top = Math.max(...names.map(fit));
        return names.filter(name => fit(name) >= top - 1);
    };
    const papers = best(Object.keys(PAPERS));
    const paper = papers[seed % papers.length];
    const shapes = best(PAPERS[paper].shapes);
    return { paper, shape: shapes[(seed >>> 8) % shapes.length], art, layout: LAYOUTS[(seed >>> 4) % LAYOUTS.length] };
}

const cache = new WeakMap();
export function coverOf(recipe) {
    if (!cache.has(recipe)) cache.set(recipe, compose(recipe));
    return cache.get(recipe);
}

const use = (id, x, y, size, rot) => `<use href="#m-${id}" x="${x - size / 2}" y="${y - size / 2}" width="${size}" height="${size}" transform="rotate(${rot} ${x} ${y})"/>`;

/** The cover as an SVG string. Only names from art.js and numbers go in. */
export function coverSvg(recipe) {
    const { shape, art, layout } = coverOf(recipe);
    const pick = { a: art[0], b: art[1] || art[0], c: art[2] || art[1] || art[0] };
    // With fewer than three drawings the small ones would only repeat the lead.
    const items = layout.items.filter(([key]) => layout.shape === null || key === 'a' || (key === 'b' ? art.length > 1 : art.length > 2));
    return `<svg viewBox="0 0 300 300" preserveAspectRatio="xMidYMid slice" aria-hidden="true">`
        + (layout.shape === null ? '' : `<g fill="${shape === 'cream' ? CREAM : PAPERS[shape].bg}">${SHAPES[layout.shape]}</g>`)
        + items.map(([key, x, y, size, rot]) => use(pick[key], x, y, size, rot)).join('') + '</svg>';
}
