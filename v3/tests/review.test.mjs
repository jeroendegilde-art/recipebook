// The outcomes an independent review found wrong, plus their neighbours. A timer
// that is too short undercooks food, so these stay covered.
import test from 'node:test';
import assert from 'node:assert/strict';
import { findTimes } from '../js/steps.js';
import { ingredientsInStep, matchesQuery } from '../js/pantry.js';
import { mergeAmounts, parseMeasure } from '../js/shopping.js';
import { scaleIngredient } from '../js/quantity.js';
import { isDinner } from '../js/plan.js';

const TIMES = [
    ['tweeënhalf uur', 150],
    ['twee en een half uur', 150],
    ['drie kwartier', 45],
    ['3 kwartier', 45],
    ['three-quarters of an hour', 45],
    ['1 hour and a half', 90],
    ['an hour and a half', 90],
    ['twenty-five minutes', 25],
    ['kwart van een uur', 15],
    ['two and a half hours', 150],
    ['one and a half hours', 90],
    ['eight minutes', 8],
    ['zes minuten', 6],
    ['vijfenveertig minuten', 45],
    ['een half uur', 30],
    ['half uurtje', 30],
    ['halfuur', 30],
    ['half an hour', 30],
    ['half a minute', .5],
    ['anderhalf uur', 90],
    ['anderhalve minuut', 1.5],
    ['een kwartier', 15],
    ['kwartiertje', 15],
    ['a quarter of an hour', 15],
    ['quarter of an hour', 15],
    ['1 uur en 15 minuten', 75],
    ['1 uur en een kwartier', 75],
    ['uur en 10 minuten', 10],
    ['an hour and 20 minutes', 80],
    ['10-12 minutes', 10],
    ['between 20 and 25 minutes', 20],
    ['tussen de 20 en 25 minuten', 20],
    ['step 2 and 5 minutes', 5],
    ['1½ hours', 90],
    ['1 1/2 uur', 90],
    ['¾ hour', 45],
    ['3/4 of an hour', 45],
    ['eight to ten minutes', 8],
    ['honderdtwintig minuten', null],
    ['30 seconds', .5],
    ['2 à 3 minuten', 2],
    ['een uur', 60],
    ['voor een minuut', 1],
    ['één uur', 60],
    ['1,5 uur', 90],
    ['drieënhalve minuut', 3.5],
    ['2 uur 30 min', 150],
    ['1-1½ hours', 60],
    ['chop half of it. 5 minutes', 5],
    ['a minute or two', 1],
    ['half the onions minutes', null],
    ['twintig tot vijfentwintig minuten', 20],
    ['one to one and a half hours', 60],
    ['45 min.', 45],
    ['3 kwartier tot een uur', 45],
    ['2 hours and a quarter', 135],
    ['a few minutes', null],
    ['overnight', null],
    ['Laat 5 minuten en een half uur', 5],
];
for (const [text, minutes] of TIMES) {
    test(`time: ${text}`, () => {
        const found = findTimes(`Cook ${text} on low.`)[0];
        assert.equal(found ? found.seconds / 60 : null, minutes);
    });
}

test('two times in one step stay two', () => {
    assert.deepEqual(findTimes('Bak 5 minuten en daarna een half uur in de oven').map(t => t.seconds), [300, 1800]);
    assert.deepEqual(findTimes('Rest 1 hour, then 10 minutes more').map(t => t.seconds), [3600, 600]);
});

const used = (step, ...lines) => ingredientsInStep(step, lines).map(i => lines[i]);
test('pepper the vegetable and pepper the spice', () => {
    assert.deepEqual(used('Soften the onion and peppers', '1 onion', '2 red bell peppers', 'Black pepper'), ['1 onion', '2 red bell peppers']);
    assert.deepEqual(used('Voeg de pepers toe', '2 rode pepers', 'zwarte peper'), ['2 rode pepers']);
    assert.deepEqual(used('Snijd de peper fijn', '1 rode peper', 'peper'), ['1 rode peper']);
    assert.deepEqual(used('Snijd het vlees en bestrooi met peper en zout', '500 g rundvlees', '1 rode peper', 'peper', 'zout'), ['500 g rundvlees', 'peper', 'zout']);
    assert.deepEqual(used('Season with pepper', 'pepper', '1 onion'), ['pepper']);
});

test('searching across languages, with cuts and phrases', () => {
    assert.ok(matchesQuery({ title: 'Pasta', ingredients: ['500 g gehakt'] }, 'minced beef'));
    assert.ok(matchesQuery({ title: 'Curry', ingredients: ['2 sweet potatoes'] }, 'zoete aardappel curry'));
    assert.ok(matchesQuery({ title: 'Kip', ingredients: ['300 g kipfilet'] }, 'chicken breast'));
    assert.ok(!matchesQuery({ title: 'Dij', ingredients: ['300 g kippendij'] }, 'chicken breast'));
});

test('a thousand is not one', () => {
    assert.equal(mergeAmounts('1.000 g', '500 g'), '1500 g');
    assert.equal(scaleIngredient('1.000 g meel', 2), '2000 g meel');
    assert.equal(scaleIngredient('1.500 kg meel', 2), '3 kg meel');
    assert.deepEqual(parseMeasure('1.000 g'), { qty: 1000, unit: 'g' });
});

test('savoury pies are dinner, sweet ones are not', () => {
    const dinner = title => isDinner({ title, instructions: ['x'] });
    for (const title of ['Hartige taart', 'Viskoekjes', 'Fish pie', 'Crab cakes', 'Koekenpan pizza']) assert.ok(dinner(title), title);
    for (const title of ['Carrot cake', 'Appeltaart', 'Cheesecake', 'Pumpkin pie']) assert.ok(!dinner(title), title);
});

test('egg yolks and a whole egg in one step', () => {
    assert.deepEqual(used('Whisk the egg yolks, the whole egg and the pecorino', '4 egg yolks', '1 egg', '100 g pecorino'), ['4 egg yolks', '1 egg', '100 g pecorino']);
    assert.deepEqual(used('Whisk the egg yolks', '4 egg yolks', '1 egg'), ['4 egg yolks']);
    assert.deepEqual(used('Top with the flaked almonds', '50 g flaked almonds', '100 g ground almonds'), ['50 g flaked almonds']);
});
