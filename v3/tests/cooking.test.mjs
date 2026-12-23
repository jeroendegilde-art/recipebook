// The parts that read recipes: times, ingredients per step, search, week ideas.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findTimes, formatDuration, formatClock, timerLabel, clockMinutes, methodLines } from '../js/steps.js';
import { matchesQuery, aisleOf, isStaple, ingredientsInStep } from '../js/pantry.js';
import { compose, coverSvg } from '../js/covers.js';
import { fillDays, suggest, ago } from '../js/plan.js';
import { mergeAmounts } from '../js/shopping.js';

const recipe = (id, extra = {}) => ({ id, title: id, servings: '', ingredients: [], instructions: [], notes: '', cooked: [], favorite: false, folderId: '', createdAt: '2026-01-01', ...extra });

test('times in Dutch and English become seconds', () => {
    const seconds = text => findTimes(text).map(time => time.seconds);
    assert.deepEqual(seconds('Bak 10 minuten.'), [600]);
    assert.deepEqual(seconds('Simmer for 10-12 minutes'), [600]);
    assert.deepEqual(seconds('Laat anderhalf uur stoven, rust 5 min'), [5400, 300]);
    assert.deepEqual(seconds('Cook 1 hour and 20 minutes'), [4800]);
    assert.deepEqual(seconds('Heat to 200 °C and add 2 eggs'), []);
});

test('durations and clocks read naturally', () => {
    assert.equal(formatDuration(2100), '35 min');
    assert.equal(formatClock(2100), '35:00');
    assert.equal(formatClock(3661), '1:01:01');
});

test('a timer is named after the step, without the time', () => {
    assert.equal(timerLabel('Rooster 35 minuten, tot de randen kleuren.'), 'Rooster, tot de randen kleuren');
    assert.equal(timerLabel('Simmer for 10 minutes.'), 'Simmer');
    assert.equal(timerLabel('10 minuten'), 'Timer');
});

test('method: headings do not count as steps', () => {
    const lines = methodLines(recipe('a', { instructions: ['Saus:', 'Roer.', 'Kook 5 minuten.'] }));
    assert.deepEqual(lines.map(line => line.heading || line.n), ['Saus', 1, 2]);
    assert.equal(clockMinutes(recipe('a', { instructions: ['Bak 5 minuten.', 'Kook 10 minuten.'] })), 15);
});

test('search crosses languages and needs every word', () => {
    const chicken = recipe('c', { title: 'Lemon chicken', ingredients: ['8 chicken thighs', '2 lemons'] });
    assert.ok(matchesQuery(chicken, 'kip'));
    assert.ok(matchesQuery(chicken, 'kip citroen'));
    assert.ok(!matchesQuery(chicken, 'kip zalm'));
});

test('groceries land in the right aisle', () => {
    assert.equal(aisleOf('halfvolle melk'), 'dairy');
    assert.equal(aisleOf('kipfilet'), 'meat');
    assert.equal(aisleOf('volkoren brood'), 'bakery');
    assert.equal(aisleOf('batterijen'), 'other');
    assert.ok(isStaple('1 el olijfolie'));
    assert.ok(!isStaple('2 uien'));
});

test('a step shows only the ingredients it uses', () => {
    const list = ['1 ui', '400 g tomaten', '200 g spaghetti'];
    assert.deepEqual(ingredientsInStep('Fruit de ui en voeg de tomaten toe.', list), [0, 1]);
});

test('a cover is always the same and contains no recipe text', () => {
    const evil = recipe('x', { title: '"><script>alert(1)</script>', ingredients: ['1 kg tomaten'] });
    assert.deepEqual(compose(evil), compose({ ...evil }));
    assert.ok(!coverSvg(evil).includes('script'));
});

test('week ideas do not repeat and never invent recipes', () => {
    const book = ['a', 'b', 'c'].map(id => recipe(id, { ingredients: ['1 kip'], instructions: ['Bak 20 minuten.'] }));
    const days = ['2026-12-23', '2026-12-24', '2026-12-25', '2026-12-26'];
    const ideas = fillDays(days, book, { today: days[0], planned: [], seed: 3 });
    assert.equal(ideas.length, 3);
    assert.equal(new Set(ideas.map(idea => idea.recipeId)).size, 3);
    assert.ok(book.includes(suggest(book, { today: days[0], seed: 1 })));
    assert.equal(ago('2026-12-22', '2026-12-23'), 'yesterday');
});

test('amounts add up across units', () => {
    assert.equal(mergeAmounts('500 g', '1 kg'), '1.5 kg');
    assert.equal(mergeAmounts('2', '3'), '5');
});
