# Thali Meal Planner

A mobile-first web app that builds a day's Indian thali (breakfast, lunch and dinner) from your diet, cook time, phase, nutrients, fridge ingredients and protein goal.

Everything runs in the browser: no backend, no build step, no dependencies.

## Run locally

```bash
npm start
```

Then open http://localhost:8765. (`npm start` runs a static server through `npx serve`; no `npm install` needed.)

The app must be served over HTTP. Opening `index.html` directly as a file will not load the recipe data.

## Project layout

```
index.html              page shell
css/                    variables, layout, components
js/data/                recipes.json (155 recipes), sides.json, library.js (data loading)
js/engine/              filterEngine, scoringEngine, proteinEngine (pure logic, no DOM)
js/ui/                  renderers.js (markup), app.js (state and events)
```

## Diet modes

Vegan ⊂ Veg ⊂ Veg + egg ⊂ Non-veg: each mode includes every recipe of the modes before it.
