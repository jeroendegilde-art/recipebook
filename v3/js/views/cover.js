// The picture of a recipe: your photo or the one from the site, and otherwise
// a cover drawn from its ingredients. A photo that will not load falls back to
// the drawing.

import { h, safeImage } from '../dom.js';
import { PAPERS, coverOf, coverSvg } from '../covers.js';

export const paperOf = recipe => PAPERS[coverOf(recipe).paper];

/** Colours of the recipe's paper, for the surface around the cover. */
export function paint(el, recipe) {
    const paper = paperOf(recipe);
    el.style.setProperty('--paper', paper.bg);
    el.style.setProperty('--paper-ink', paper.ink);
    el.dataset.tone = paper.ink === '#ffffff' ? 'deep' : 'light';
    return el;
}

export function cover(recipe, { className = '', shared = false, eager = false } = {}) {
    const el = paint(h('div', { class: `cover ${className}`.trim(), dataset: shared ? { cover: recipe.id } : null }), recipe);
    const draw = () => { el.classList.remove('has-photo'); el.innerHTML = coverSvg(recipe); }; // constants and numbers only
    const photo = recipe.image && safeImage(recipe.image);
    if (!photo) { draw(); return el; }
    const img = h('img', { src: photo, alt: '', loading: eager ? 'eager' : 'lazy', decoding: 'async', referrerpolicy: 'no-referrer' });
    img.addEventListener('error', draw);
    el.classList.add('has-photo');
    el.appendChild(img);
    return el;
}
