// The text of a step, with every time in it as a button that starts a timer.

import { h, icon, toast } from '../dom.js';
import { findTimes, formatDuration, timerLabel } from '../steps.js';
import { startTimer } from '../timers.js';

const HEAT = /\d{2,3}\s*(?:°|º)\s*C?\b|\d{2,3}\s*(?:degrees|graden)\b/gi;

function withHeat(text) {
    const parts = [];
    let at = 0;
    for (const match of text.matchAll(HEAT)) {
        parts.push(text.slice(at, match.index), h('strong', { class: 'heat' }, match[0]));
        at = match.index + match[0].length;
    }
    parts.push(text.slice(at));
    return parts;
}

export function beginTimer(step, seconds, recipe) {
    startTimer({ label: timerLabel(step), seconds, recipeId: recipe.id });
    toast(`Timer set for ${formatDuration(seconds)}`, { duration: 1800 });
}

export function stepText(step, recipe) {
    const parts = [];
    let at = 0;
    for (const time of findTimes(step)) {
        parts.push(withHeat(step.slice(at, time.start)), h('button', {
            class: 'time', type: 'button', 'aria-label': `${time.text}: start a timer of ${formatDuration(time.seconds)}`,
            onclick: e => { e.stopPropagation(); beginTimer(step, time.seconds, recipe); },
        }, icon('timer'), time.text));
        at = time.end;
    }
    parts.push(withHeat(step.slice(at)));
    return parts;
}
