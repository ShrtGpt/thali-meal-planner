import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DIET_MODES, shuffleDay, swapMeal, closeGap, dailyProtein, rankAlternatives, placeRecipe, planDay,
  allowsDiet, avoidsOk, slotPool
} from '../src/index.ts';
import type { Plan } from '../src/index.ts';
import { RECIPES as R, SIDES, prefs } from './fixtures.ts';

const SLOTS = ['breakfast', 'slot_a', 'lunch', 'slot_b', 'dinner'];

test('added slots draw from snacks and keep their order', () => {
  assert.equal(slotPool('lunch'), 'lunch');
  assert.equal(slotPool('slot_x'), 'snack');
  for (const diet of DIET_MODES) for (const avoid of [[], ['gluten', 'dairy']]) {
    const p = prefs({ diet, avoid, cookMode: 'slow', fridgeIngredients: ['paneer'] });
    let plan: Plan = {};
    for (let i = 0; i < 25; i++) {
      plan = shuffleDay(R, p, plan, { slots: SLOTS, lockedTypes: i % 7 ? [] : ['slot_a'] });
      assert.deepEqual(Object.keys(plan), SLOTS);
      plan = swapMeal(R, p, plan, 'slot_b');
      const out = closeGap(R, SIDES, p, plan, 150);
      assert.equal(new Set(SLOTS.map((t) => out.plan[t]!.recipe.id)).size, SLOTS.length, 'dupes');
      for (const t of SLOTS) {
        const m = out.plan[t]!;
        for (const x of [m.recipe, ...m.sides]) { assert.ok(allowsDiet(diet, x.diet)); assert.ok(avoidsOk(x, avoid)); }
        if (t.startsWith('slot_') && !m.relaxed.includes('mealType')) assert.ok(m.recipe.mealType.includes('snack'));
      }
      assert.ok(dailyProtein(out.plan) >= dailyProtein(plan));
    }
  }
  assert.deepEqual(Object.keys(planDay(R, prefs())), ['breakfast', 'lunch', 'dinner']);
});

test('alternatives leave out today and place into one slot only', () => {
  const p = prefs({ diet: 'eggetarian', fridgeIngredients: ['paneer'] });
  const plan = planDay(R, p, { slots: SLOTS });
  const today = Object.values(plan).map((m) => m.recipe.id);
  for (const t of SLOTS) {
    const alts = rankAlternatives(R, p, plan, t);
    assert.equal(alts.length, 8);
    assert.ok(alts.every((a) => !today.includes(a.recipe.id)));
    assert.deepEqual(rankAlternatives(R, p, plan, t).map((a) => a.recipe.id), alts.map((a) => a.recipe.id), 'stable');
    const next = placeRecipe(R, p, plan, t, alts[0]!.recipe.id);
    assert.equal(next[t]!.recipe.id, alts[0]!.recipe.id);
    assert.deepEqual(next[t]!.sides, []);
    for (const o of SLOTS) if (o !== t) assert.equal(next[o], plan[o]);
  }
});
