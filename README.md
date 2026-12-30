# Thali Meal Planner

A mobile-first web app that builds a day's Indian thali (breakfast, lunch and dinner) from your diet, cook time, phase, nutrients, fridge ingredients and protein goal.

Everything runs in the browser: no backend, no build step, no dependencies.

## Run locally

```bash
npm start
```

Then open http://localhost:8765. (`npm start` runs a static server through `npx serve`; no `npm install` needed.)

While editing, run `npm run start:dev` instead and open http://localhost:8766. It reloads the page whenever an HTML, CSS, JS or JSON file changes (Browsersync through `npx`; CSS changes apply without a full reload).

The app must be served over HTTP. Opening `index.html` directly as a file will not load the recipe data.

## Project layout

```
index.html              planner page
my-meals.html           "My dishes" page: save your own dishes
css/                    variables, layout, components
js/data/                recipes.json (155 recipes), sides.json, library.js (data loading),
                        customMeals.js (your own meals, stored in this browser)
js/engine/              filterEngine, scoringEngine, proteinEngine, inferEngine
                        (allergen tags and name-based guesses; all pure logic, no DOM)
js/ui/                  renderers.js (markup), app.js (planner state and events),
                        myMeals.js (My dishes page), dishArt.js (dish illustrations),
                        theme.js (light / dark / system theme)
```

## Diet modes

Vegan ⊂ Veg ⊂ Veg + egg ⊂ Non-veg: each mode includes every recipe of the modes before it.

## Meals of the day

Every day has the three main meals: breakfast, lunch and dinner. "Add a meal" adds
up to 4 more, each with a name and time (e.g. "Evening snack" at 5:30 pm). Added meals
sit in time order, draw from recipes tagged `snack`, and count toward the protein goal.
The plan is keyed by slot id, so the engine handles any number of slots
(`slotPool()` in `filterEngine.js` maps an added slot to the snack pool).

"My dishes" (`my-meals.html`) is different: it saves dishes you cook so they join
the shuffle.
