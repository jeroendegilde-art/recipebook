// Choosing what to eat. Pure functions, no DOM. Tested in tests/.

import { coverArt } from './pantry.js';

const dayNumber = key => { const [y, m, d] = key.split('-').map(Number); return Math.round(Date.UTC(y, m - 1, d) / 864e5); };
export const daysBetween = (from, to) => dayNumber(to) - dayNumber(from);

export const lastCooked = recipe => recipe.cooked?.[recipe.cooked.length - 1] || '';

/** "today", "yesterday", "9 days ago", "3 weeks ago", "5 months ago" */
export function ago(key, today) {
    const days = daysBetween(key, today);
    if (days <= 0) return 'today';
    if (days === 1) return 'yesterday';
    if (days < 14) return `${days} days ago`;
    if (days < 60) return `${Math.round(days / 7)} weeks ago`;
    if (days < 365) return `${Math.round(days / 30.4)} months ago`;
    const years = Math.round(days / 365);
    return years === 1 ? 'a year ago' : `${years} years ago`;
}

function noise(text) {
    let value = 2166136261;
    for (let i = 0; i < text.length; i++) value = Math.imul(value ^ text.charCodeAt(i), 16777619);
    value ^= value >>> 15;
    return (Math.imul(value, 2246822519) >>> 0) / 4294967296;
}

// Baking and sweets are not dinner.
const SWEET = /\b(\w*cakes?|\w*taart\w*|\w*cookies?|\w*koek\w*|brownies?|muffins?|banana bread|bananenbrood|scones?|ice cream|ijs|mousse|pudding|dessert|toetje|granola|smoothie\w*|cupcakes?|\w*pancakes?|pannenkoeken|pies?|jam|tiramisu|cheesecake|crumble|waffles?|wafels|chocolate mousse|limonade|cocktail)\b/i;
// "Hartige taart", "fish pie", "crab cakes", "koekenpanpizza": those are.
const SAVORY = /\b(hartige?|savou?ry|\w*vis|vis\w+|fish\w*|salmon|zalm\w*|tuna|tonijn\w*|crab|krab\w*|shrimp|garnalen\w*|meat|\w*vlees\w*|beef|steak|cottage pie|shepherd'?s|chicken|kip|kip\w+|pizza\w*|potato|aardappel\w*|spinach|spinazie\w*|leek|prei\w*|onion|uien\w*|mushroom|champignon\w*|tomato|tomaten\w*|broccoli\w*|courgette\w*|quiche|koekenpan\w*|rice cakes?|maiskoek\w*|corn cakes?|cheese pie|kaastaart|spekpannenkoek\w*)\b/i;
export const isDinner = recipe => (!SWEET.test(recipe.title) || SAVORY.test(recipe.title)) && recipe.instructions.length > 0;

/**
 * How good an idea is this for tonight? Not eaten lately counts, a favorite
 * counts, and there is some chance in it, the same all day on every device.
 */
export function appeal(recipe, { today, seed = 0, taken = [] }) {
    let score = noise(`${recipe.id}|${today}|${seed}`) * 5;
    const last = lastCooked(recipe);
    if (!last) score += 1.5;
    else score += Math.min(4, daysBetween(last, today) / 14) - (daysBetween(last, today) < 10 ? 6 : 0);
    if (recipe.favorite) score += 1.5;
    if (!isDinner(recipe)) score -= 20;
    // Not two days of the same main ingredient in a row.
    const lead = coverArt(recipe, 1)[0];
    score -= taken.filter(other => coverArt(other, 1)[0] === lead).length * 4;
    return score;
}

export function suggest(recipes, options) {
    const { exclude = new Set() } = options;
    let best = null;
    let top = -Infinity;
    for (const recipe of recipes) {
        if (exclude.has(recipe.id)) continue;
        const score = appeal(recipe, options);
        if (score > top) { top = score; best = recipe; }
    }
    return best;
}

/** A recipe for every open day, without repeats. Fewer recipes than days: the rest stays open. */
export function fillDays(days, recipes, { today, planned = [], seed = 0 }) {
    const byId = new Map(recipes.map(recipe => [recipe.id, recipe]));
    const taken = planned.map(meal => byId.get(meal.recipeId)).filter(Boolean);
    const exclude = new Set(taken.map(recipe => recipe.id));
    const dinners = recipes.filter(isDinner);
    const result = [];
    for (const date of days) {
        const pick = suggest(dinners, { today, seed: `${seed}|${date}`, exclude, taken });
        if (!pick) break;
        exclude.add(pick.id);
        taken.push(pick);
        result.push({ date, recipeId: pick.id });
    }
    return result;
}
