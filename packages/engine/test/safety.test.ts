import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DIET_MODES, ALLERGENS, DONT_EAT, avoidsOk, allowsDiet,
  shuffleDay, swapMeal, planDay, closeGap, buildCustomRecipe, buildVocabulary, inferContains
} from '../src/index.ts';
import type { Plan } from '../src/index.ts';
import { RECIPES, SIDES, MAIN, prefs } from './fixtures.ts';

const V = buildVocabulary(RECIPES, SIDES);
const CUSTOM = [
  { id: 'custom_a', name: "Mom's paneer pulao", mealType: ['lunch', 'dinner'] },
  { id: 'custom_b', name: 'Aloo matar', mealType: ['dinner'], diet: 'vegan' },
  { id: 'custom_c', name: 'Chicken 65', mealType: ['dinner'] },
  { id: 'custom_d', name: 'Egg roll', mealType: ['breakfast'] }
].map((m) => buildCustomRecipe(m as any, V));
const R = [...RECIPES, ...CUSTOM];

test('avoid list is a hard rule for mains and sides, across diets, swaps and protein fixes', () => {
  const tags = [...ALLERGENS, ...DONT_EAT].map(([t]) => t);
  const combos = [...tags.map((t) => [t]), ['gluten', 'dairy', 'onion_garlic'], ['soy', 'peanut', 'treenut', 'sesame']];
  let customSeen = 0;
  for (const avoid of combos) for (const diet of DIET_MODES) {
    const p = prefs({ diet, cookMode: 'slow', avoid, fridgeIngredients: ['paneer', 'tofu', 'wheat flour'] });
    let plan: Plan = {};
    for (let i = 0; i < 15; i++) {
      plan = swapMeal(R, p, shuffleDay(R, p, plan), MAIN[i % 3]!);
      const out = closeGap(R, SIDES, p, plan, 150);
      for (const t of MAIN) {
        const m = out.plan[t];
        assert.ok(m, `empty ${t} ${avoid} ${diet}`);
        if (m.recipe.custom) customSeen++;
        for (const x of [m.recipe, ...m.sides]) {
          assert.ok(avoidsOk(x, avoid), `${avoid}/${diet}: ${x.name} has ${x.contains}`);
          assert.ok(allowsDiet(diet, x.diet), `${diet}: ${x.name}`);
        }
      }
      assert.equal(new Set(MAIN.map((t) => out.plan[t]!.recipe.id)).size, 3, 'dupes');
    }
  }
  assert.ok(customSeen > 0, 'own dishes should show up');
});

test('soy shows up when not avoided', () => {
  const soy = (x: { contains: string[] }) => x.contains.includes('soy');
  let seen = false;
  for (let i = 0; i < 200 && !seen; i++) {
    const p = planDay(RECIPES, prefs({ diet: 'vegan', cookMode: 'slow', nutrients: [] }));
    seen = MAIN.some((t) => soy(p[t]!.recipe));
  }
  assert.ok(seen);
});

test('allergen tags in the data match the inference rules', () => {
  for (const r of RECIPES) {
    const want = inferContains([r.name, ...r.ingredients, ...r.steps].join(' | '));
    assert.deepEqual([...r.contains].sort(), [...want].sort(), r.name);
  }
});

test('own dish: diet, allergens and steps come from name and recipe text', () => {
  const r = buildCustomRecipe({
    id: 'x', name: 'Nani ki khichdi', mealType: ['dinner'],
    recipe: '1. Wash moong dal and rice.\n2) Temper cumin in ghee.\n- Crack 2 eggs on top.'
  }, V);
  assert.equal(r.diet, 'eggetarian');
  assert.deepEqual(r.steps, ['Wash moong dal and rice.', 'Temper cumin in ghee.', 'Crack 2 eggs on top.']);
  assert.ok(r.contains.includes('dairy') && r.contains.includes('egg'));
  assert.equal(r.cookMode, null);
  const plain = buildCustomRecipe({ id: 'y', name: 'Aloo matar', mealType: ['lunch'] }, V);
  assert.deepEqual(plain.ingredients.sort(), ['peas', 'potato']);
  assert.deepEqual(plain.steps, []);
});
