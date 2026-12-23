// Reading a cooking step: the times in it become timers. Pure functions, no
// DOM. Tested in tests/.

import { isHeading } from './quantity.js';

const FRACTION = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
const NUM = '(?:\\d+\\s*[½¼¾⅓⅔]|\\d+\\s+\\d\\/\\d|\\d\\/\\d|\\d+(?:[.,]\\d+)?|[½¼¾⅓⅔])';
const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, ten: 10, fifteen: 15, twenty: 20, thirty: 30, een: 1, twee: 2, drie: 3, vier: 4, vijf: 5, tien: 10, vijftien: 15, twintig: 20, dertig: 30 };
const HOUR = 'hours?|hrs?|hr|uren|uur|uurtje';
const MINUTE = 'minutes?|mins?|minuten|minuut|minuutjes';
const SECOND = 'seconds?|secs?|seconden|seconde';
const RANGE = '(?:\\s*(?:-|–|—|to|tot|à|or|of)\\s*(?:about\\s+)?)';
const VALUE = `(?:${NUM}|\\b(?:${Object.keys(WORDS).join('|')})\\b)`;

const TIME = new RegExp(
    `(half an hour|(?:een )?half uur(?:tje)?|half ?uurtje|an hour and a half|anderhalf uur|(?:three )?quarters? of an hour|(?:een )?kwartier(?:tje)?|\\ban hour\\b)`
    + `|(${VALUE})(?:${RANGE}(${VALUE}))?[\\s-]*(${HOUR}|${MINUTE}|${SECOND})\\b`
    + `(?:(?:\\s*(?:and|en|,))?\\s*(${NUM})\\s*(${MINUTE})\\b)?`,
    'gi',
);
const FIXED = [
    [/three quarters/i, 45], [/an hour and a half|anderhalf/i, 90], [/quarter|kwartier/i, 15], [/half/i, 30], [/an hour/i, 60],
];

function toNumber(text) {
    const value = String(text).trim().toLowerCase();
    if (WORDS[value]) return WORDS[value];
    let m = /^(\d+)?\s*([½¼¾⅓⅔])$/.exec(value);
    if (m) return Number(m[1] || 0) + FRACTION[m[2]];
    m = /^(?:(\d+)\s+)?(\d)\/(\d)$/.exec(value);
    if (m) return Number(m[1] || 0) + Number(m[2]) / Number(m[3]);
    return Number(value.replace(',', '.'));
}

const unitSeconds = unit => (/^(h|u)/i.test(unit) ? 3600 : /^s/i.test(unit) ? 1 : 60);

/**
 * Times in a step: [{ start, end, text, seconds, max }]. A range counts from
 * its lower end ("10-12 minutes" rings at 10), because you can always go on.
 */
export function findTimes(step) {
    const text = String(step ?? '');
    const times = [];
    for (const m of text.matchAll(TIME)) {
        let seconds;
        let max;
        if (m[1]) {
            seconds = max = FIXED.find(([pattern]) => pattern.test(m[1]))[1] * 60;
        } else {
            const unit = unitSeconds(m[4]);
            const extra = m[5] ? toNumber(m[5]) * 60 : 0;
            seconds = toNumber(m[2]) * unit + extra;
            max = m[3] ? toNumber(m[3]) * unit + extra : seconds;
        }
        seconds = Math.round(seconds);
        max = Math.round(Math.max(seconds, max));
        if (!(seconds >= 5) || seconds > 24 * 3600) continue;
        // "every 10 minutes", "after 5 minutes" is still a useful timer; "5 minutes per side" too.
        times.push({ start: m.index, end: m.index + m[0].length, text: m[0], seconds, max });
    }
    return times;
}

/** "1 h 20 min", "45 min", "30 sec" */
export function formatDuration(seconds) {
    if (seconds < 60) return `${seconds} sec`;
    const minutes = Math.round(seconds / 60);
    const hours = Math.floor(minutes / 60);
    if (hours === 0) return `${minutes} min`;
    return minutes % 60 ? `${hours} h ${minutes % 60} min` : `${hours} h`;
}

/** "12:05", "1:02:09" */
export function formatClock(seconds) {
    const total = Math.max(0, Math.ceil(seconds));
    const pad = n => String(n).padStart(2, '0');
    const hours = Math.floor(total / 3600);
    const rest = `${pad(Math.floor((total % 3600) / 60))}:${pad(total % 60)}`;
    return hours ? `${hours}:${rest}` : rest.replace(/^0(\d)/, '$1');
}

const clockCache = new WeakMap();

/**
 * All times in the method added up, in minutes. That is a lower bound: the
 * chopping comes on top. 0 when the method names no times.
 */
export function clockMinutes(recipe) {
    if (!clockCache.has(recipe)) {
        const seconds = (recipe.instructions || []).reduce((sum, step) => sum + findTimes(step).reduce((n, t) => n + t.seconds, 0), 0);
        clockCache.set(recipe, Math.ceil(seconds / 60));
    }
    return clockCache.get(recipe);
}

/** Lines of the method: numbered steps, and headings that carry no number. */
export function methodLines(recipe) {
    let n = 0;
    return (recipe.instructions || []).map((text, index) => (isHeading(text) && text.length < 60
        ? { index, heading: text.replace(/:\s*$/, '') }
        : { index, n: ++n, text }));
}

/** What a kitchen timer for this step is called: its first few words. */
export function timerLabel(step) {
    // The clock already shows the time, so leave it out of the name.
    let text = String(step ?? '');
    for (const time of findTimes(text).reverse()) text = text.slice(0, time.start) + text.slice(time.end);
    const words = text.replace(/\s+/g, ' ').replace(/\b(?:for|gedurende|about|ongeveer|circa|ca\.)\s*(?=[,.;]|$)/gi, '').replace(/ ([,.;])/g, '$1').trim().split(' ');
    const label = words.slice(0, 5).join(' ').replace(/[.,;:]+$/, '');
    return !label ? 'Timer' : words.length > 5 ? `${label}…` : label;
}
