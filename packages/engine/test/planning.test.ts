import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DIET_MODES, COOK_MODES, filterRecipes, allowsDiet, matchFridge,
  scoreRecipe, pickFromTop, planDay, shuffleDay, swapMeal, rankRecipes
} from '../src/index.ts';
import type { Recipe } from '../src/index.ts';
import { RECIPES as R, MAIN, prefs } from './fixtures.ts';

test('a day has 3 unique meals that fit diet, meal type and cook mode', () => {
  for (const diet of DIET_MODES) for (const cookMode of COOK_MODES) {
    let plan = {};
    for (let i = 0; i < 200; i++) {
      plan = shuffleDay(R, prefs({ diet, cookMode }), plan);
      const meals = MAIN.map((t) => (plan as any)[t]);
      assert.ok(meals.every(Boolean), 'empty slot');
      assert.equal(new Set(meals.map((m) => m.recipe.id)).size, 3, 'duplicate');
      MAIN.forEach((t, k) => {
        const m = meals[k];
        assert.ok(allowsDiet(diet, m.recipe.diet), `${diet} got ${m.recipe.diet}`);
        if (!m.relaxed.includes('mealType')) assert.ok(m.recipe.mealType.includes(t));
        if (!m.relaxed.includes('cookMode')) assert.ok(COOK_MODES.indexOf(m.recipe.cookMode) <= COOK_MODES.indexOf(cookMode));
      });
    }
  }
});

test('diet modes nest: vegan ⊂ veg ⊂ eggetarian ⊂ non-veg', () => {
  assert.ok(!R.filter((r) => allowsDiet('veg', r.diet)).some((r) => r.diet === 'eggetarian' || r.diet === 'non-veg'));
  assert.ok(!R.filter((r) => allowsDiet('eggetarian', r.diet)).some((r) => r.diet === 'non-veg'));
  assert.equal(R.filter((r) => allowsDiet('non-veg', r.diet)).length, R.length);
  assert.ok(R.filter((r) => allowsDiet('vegan', r.diet)).every((r) => r.diet === 'vegan'));
});

test('fridge items filter and boost, with Hindi names and plurals', () => {
  for (let i = 0; i < 100; i++) {
    const p = planDay(R, prefs({ diet: 'non-veg', fridgeIngredients: ['chicken'] }));
    for (const t of MAIN) assert.ok(p[t]!.fridgeHits.includes('chicken'), t);
    const q = planDay(R, prefs({ diet: 'veg', fridgeIngredients: ['Palak', 'paneer'] }));
    for (const t of MAIN) assert.ok(q[t]!.fridgeHits.length > 0, t);
  }
  const palak = R.find((x) => x.name.startsWith('Palak paneer'))!;
  assert.deepEqual(matchFridge(palak, ['palak', 'Tomatoes', 'paneer']), ['palak', 'paneer']);
  assert.equal(matchFridge(R.find((x) => x.name === 'Keema matar with roti')!, ['keema']).length, 1);
});

test('filters relax in order (fridge, cook mode, meal type) so a slot is never empty', () => {
  const none = filterRecipes(R, { diet: 'vegan', mealType: 'breakfast', fridgeIngredients: ['dragonfruit'] });
  assert.ok(none.recipes.length && none.relaxed.includes('fridge'));
  const base = { phase: [], steps: [], proteinGrams: 5, cookMinutes: 10, region: null, pulse: null, nutrients: [], contains: [] };
  const tiny = [
    { ...base, id: 'a', name: 'a', diet: 'vegan', mealType: ['lunch'], cookMode: 'slow', ingredients: ['x'], zone: 'grain' },
    { ...base, id: 'b', name: 'b', diet: 'vegan', mealType: ['dinner'], cookMode: 'slow', ingredients: ['y'], zone: 'pulse' },
    { ...base, id: 'c', name: 'c', diet: 'vegan', mealType: ['dinner'], cookMode: 'quick', ingredients: ['z'], zone: 'sabzi' }
  ] as Recipe[];
  const c = filterRecipes(tiny, { diet: 'vegan', mealType: 'lunch', cookMode: 'quick', fridgeIngredients: ['q'] });
  assert.deepEqual(c.relaxed, ['fridge', 'cookMode']);
  assert.deepEqual(c.recipes.map((r) => r.id), ['a']);
  const m = filterRecipes(tiny, { diet: 'vegan', mealType: 'breakfast', cookMode: 'quick' });
  assert.deepEqual(m.relaxed, ['cookMode', 'mealType']);
  assert.equal(m.recipes.length, 3);
  const day = planDay(tiny, prefs({ diet: 'vegan', cookMode: 'quick' }));
  assert.equal(new Set(MAIN.map((t) => day[t]!.recipe.id)).size, 3);
});

test('scoring weights', () => {
  const r = R.find((x) => x.name.startsWith('Palak paneer'))!;
  const s = scoreRecipe(r, {
    phase: 'high_protein', nutrients: ['iron', 'calcium', 'zinc'], fridgeIngredients: ['spinach', 'paneer'],
    dayMeals: [{ zone: r.zone, pulse: null }, { zone: 'grain', pulse: null }], recentIds: [r.id]
  }, () => 0.5);
  assert.deepEqual(s.breakdown, { random: 1, phase: 3, nutrients: 4, fridge: 8, repeat: -3, recent: -2 });
  assert.equal(s.score, 11);
  const p = R.find((x) => x.pulse === 'rajma')!;
  assert.equal(scoreRecipe(p, { dayMeals: [{ zone: 'grain', pulse: 'rajma' }] }, () => 0).breakdown.repeat, -3);
});

test('picks come from the top 35%', () => {
  const ranked = rankRecipes(R, prefs());
  const lim = Math.ceil(ranked.length * 0.35);
  for (let i = 0; i < 2000; i++) assert.ok(ranked.indexOf(pickFromTop(ranked)!) < lim);
  assert.equal(pickFromTop(ranked, () => 0.9999), ranked[lim - 1]);
});

test('shuffle varies and keeps locks; swap changes one slot', () => {
  const p = prefs({ diet: 'eggetarian' });
  let plan = planDay(R, p);
  const seen = new Set<string>();
  for (let i = 0; i < 50; i++) { plan = shuffleDay(R, p, plan); seen.add(MAIN.map((t) => plan[t]!.recipe.id).join()); }
  assert.ok(seen.size > 40, `variety ${seen.size}`);
  const lunch = plan.lunch!.recipe.id;
  for (let i = 0; i < 50; i++) { plan = shuffleDay(R, p, plan, { lockedTypes: ['lunch'] }); assert.equal(plan.lunch!.recipe.id, lunch); }
  const s = swapMeal(R, p, plan, 'dinner');
  assert.notEqual(s.dinner!.recipe.id, plan.dinner!.recipe.id);
  assert.equal(s.breakfast, plan.breakfast);
  assert.equal(s.lunch, plan.lunch);
  assert.ok(JSON.parse(JSON.stringify(s)).dinner.recipe.id, 'serializable');
});

test('inputs are never mutated', () => {
  const before = JSON.stringify(R);
  const p = prefs({ diet: 'non-veg', fridgeIngredients: ['egg'] });
  const pj = JSON.stringify(p);
  shuffleDay(R, p, planDay(R, p), { lockedTypes: ['breakfast'] });
  assert.equal(JSON.stringify(R), before);
  assert.equal(JSON.stringify(p), pj);
});

test('a shuffle takes under 10 ms', () => {
  const t0 = performance.now();
  for (let i = 0; i < 200; i++) shuffleDay(R, prefs({ diet: 'non-veg', fridgeIngredients: ['onion', 'tomato', 'paneer'] }), {});
  assert.ok((performance.now() - t0) / 200 < 10);
});
