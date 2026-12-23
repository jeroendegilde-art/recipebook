# Recipe Book, version 3

A cookbook that answers three questions: what do we eat, what do I need, and what do I do now.
Plain JavaScript modules, no build step. Runs next to v1 and v2 on the same data.

## Try it

Open `/v3/?demo` for a filled kitchen in memory. Nothing you do there reaches a real account.

    python3 -m http.server 8000     # in the root of the repository, then http://localhost:8000/v3/?demo
    cd v3 && node --test tests/*.mjs

## Data

Same Firebase project, same paths as v1 and v2. Three fields are new. The older versions ignore them and leave them in place:

| Field | What |
| --- | --- |
| `recipes/{id}.cooked` | the days you made it, `['2026-12-23']` |
| `settings/shopping.meals` | the week menu, `{ id: { date, recipeId, factor, shopped, order } }` |
| `settings/shopping.aisles` | the aisle you moved a product to |

Your own photo is stored in `image` as a small JPEG (at most about 180 kB).

## Where things are

- `js/store.js`: the only place that changes data. Screens read `state` and listen with `on()`.
- `js/pantry.js`: one table of foods in Dutch and English. Search, aisles, covers and "what do I need in this step" all use it. Add a word here and all four know it.
- `js/art.js`, `js/covers.js`: the drawings, and how a cover is composed from them.
- `js/steps.js`: finds the times in a step. `js/timers.js`: the kitchen timers.
- `js/plan.js`: which recipe to suggest.
- `js/views/`: the screens.
- `sw.js`: offline. A new file in `js/` also goes in the list there.

## Limits

- Timers ring while the app is open. A browser cannot ring once the phone sleeps; cook mode therefore keeps the screen on.
- "45 min on the clock" is the sum of the times in the method. Chopping comes on top.
- Without a Claude API key the app cannot read photos or change recipes.

Fonts: Sansita and Hanken Grotesk, both under the SIL Open Font License (see `fonts/`).
