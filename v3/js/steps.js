// Reading a cooking step: the times in it become timers. Pure functions, no
// DOM. Tested in tests/.

import { isHeading } from './quantity.js';

const FRACTION = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };
const NUM = '(?:\\d+\\s*[½¼¾⅓⅔]|\\d+\\s+\\d\\/\\d|\\d\\/\\d|\\d+(?:[.,]\\d+)?|[½¼¾⅓⅔])';

// Numbers in words, up to ninety-nine, in English and Dutch.
const WORDS = (() => {
    const words = { a: 1, an: 1, één: 1, anderhalf: 1.5, anderhalve: 1.5, half: 0.5, halve: 0.5, 'half a': 0.5, 'half an': 0.5, 'a half': 0.5, 'een half': 0.5, 'een halve': 0.5 };
    const en = 'one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen'.split(' ');
    const nl = 'een twee drie vier vijf zes zeven acht negen tien elf twaalf dertien veertien vijftien zestien zeventien achttien negentien'.split(' ');
    en.forEach((word, i) => { words[word] = i + 1; });
    nl.forEach((word, i) => { words[word] = i + 1; });
    nl.slice(0, 9).forEach((word, i) => ['ën', 'en', 'eneen', 'ëneen'].forEach(joint => ['half', 'halve'].forEach(half => { words[`${word}${joint}${half}`] = i + 1.5; })));
    'twenty thirty forty fifty sixty seventy eighty ninety'.split(' ').forEach((tens, t) => {
        words[tens] = (t + 2) * 10;
        en.slice(0, 9).forEach((unit, i) => ['-', ' ', ''].forEach(joint => { words[`${tens}${joint}${unit}`] = (t + 2) * 10 + i + 1; }));
    });
    'twintig dertig veertig vijftig zestig zeventig tachtig negentig'.split(' ').forEach((tens, t) => {
        words[tens] = (t + 2) * 10;
        nl.slice(0, 9).forEach((unit, i) => ['ën', 'en'].forEach(joint => { words[`${unit}${joint}${tens}`] = (t + 2) * 10 + i + 1; }));
    });
    return words;
})();
const WORD = Object.keys(WORDS).sort((a, b) => b.length - a.length).join('|');

const QUARTER = "quarters? of an hour|quarter[- ]?hours?|kwartier(?:en|tjes?)?|kwart van een uur|kwart uur";
const HOUR = '(?:of an )?hours?|hrs?|uren|uurtje|uur';
const MINUTE = 'minutes?|mins?|minuten|minuutjes?|minuut';
const SECOND = 'seconds?|secs?|seconden|seconde';
const HALF = '(?:\\s*(?:and|en|&)\\s*(?:a|an|een)?\\s*(?:half|halve)\\b)';
const VALUE = `(?:${NUM}|(?:${WORD})(?![a-zà-ÿ]))`;
const JOINED = `(?:${NUM}|(?:${WORD}))`; // "halfuur", "half uur"

// value, half, [range, value, half], unit, and what may follow: "and a half", "15 minutes", "een kwartier"
const TIME = new RegExp(
    `(${JOINED})(${HALF})?(?:(\\s*(?:-|–|—|\\b(?:to|tot|or|of|and|en)\\b|à)\\s*(?:about\\s+)?)(${VALUE})(${HALF})?)?[\\s-]*(${QUARTER}|${HOUR}|${MINUTE}|${SECOND})(?![a-zà-ÿ])`
    + `(?:(${HALF})(?!\\s*(?:${HOUR}|${MINUTE}))|\\s*(?:,|and\\b|en\\b)?\\s*(${VALUE})?[\\s-]*(${QUARTER}|quarter|kwart|${MINUTE})(?![a-zà-ÿ]))?`
    + `|(quarter of an hour|kwartier(?:tje)?|kwart van een uur)(?![a-zà-ÿ])`,
    'gi',
);

function toNumber(text) {
    const value = String(text).trim().toLowerCase().replace(/\s+/g, ' ');
    if (WORDS[value]) return WORDS[value];
    let m = /^(\d+)?\s*([½¼¾⅓⅔])$/.exec(value);
    if (m) return Number(m[1] || 0) + FRACTION[m[2]];
    m = /^(?:(\d+)\s+)?(\d)\/(\d)$/.exec(value);
    if (m) return Number(m[1] || 0) + Number(m[2]) / Number(m[3]);
    return Number(value.replace(',', '.'));
}

const unitSeconds = unit => (/quarter|kwart/i.test(unit) ? 900 : /^(h|u|of)/i.test(unit) ? 3600 : /^s/i.test(unit) ? 1 : 60);

/**
 * Times in a step: [{ start, end, text, seconds, max }]. A range counts from
 * its lower end ("10-12 minutes" rings at 10), because you can always go on.
 */
export function findTimes(step) {
    const text = String(step ?? '');
    const times = [];
    for (const m of text.matchAll(TIME)) {
        // The tail of a longer word or number ("honderdtwintig minuten"): no
        // timer is better than a wrong one.
        if (/[a-zà-ÿ\d]$/i.test(text.slice(0, m.index)) || /\d[.,/]$/.test(text.slice(0, m.index))) continue;
        let start = m.index;
        let seconds;
        let max;
        if (m[10]) {
            seconds = max = 900;
        } else {
            const unit = unitSeconds(m[6]);
            const extra = m[7] ? unit / 2 : m[9] ? (m[8] ? toNumber(m[8]) : 1) * unitSeconds(m[9]) : 0;
            const first = toNumber(m[1]) + (m[2] ? 0.5 : 0);
            const second = m[4] ? toNumber(m[4]) + (m[5] ? 0.5 : 0) : first;
            // "between 20 and 25 minutes" is a range, "step 2 and 5 minutes" is not.
            const range = !m[3] || !/and|en/i.test(m[3]) || /(between|tussen)( de)?\s*$/i.test(text.slice(0, m.index));
            if (!range) start += m[1].length + (m[2] || '').length + m[3].length;
            seconds = (range ? first : second) * unit + extra;
            max = second * unit + extra;
        }
        seconds = Math.round(seconds);
        max = Math.round(Math.max(seconds, max));
        if (!(seconds >= 5) || seconds > 24 * 3600) continue;
        // "every 10 minutes", "after 5 minutes" is still a useful timer; "5 minutes per side" too.
        times.push({ start, end: m.index + m[0].length, text: text.slice(start, m.index + m[0].length), seconds, max });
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
