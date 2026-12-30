/**
 * scoringEngine.js
 * Pure scoring and selection: scores each candidate, then picks at random from the
 * top 35% so every shuffle feels different but still fits the user's settings.
 * Randomness comes from an injectable `rng` (default Math.random) so results can be
 * reproduced in tests. No DOM access, and inputs are never mutated.
 *
 * A meal object, as returned by pickMeal / planDay, is plain JSON:
 * { mealType, recipe, score, breakdown, fridgeHits, nutrientHits, relaxed, sides }
 * (`sides` starts empty; proteinEngine adds side objects to it.)
 */

import { MEAL_TYPES, filterRecipes, matchFridge, slotPool } from './filterEngine.js';

export const WEIGHTS = Object.freeze({
  randomMax: 2,  // base score: Math.random() * 2
  phase: 3,      // recipe carries the selected phase tag
  nutrient: 2,   // per selected nutrient the recipe has
  fridge: 4,     // per fridge item the recipe uses
  repeat: -3,    // per meal already chosen today with the same zone or pulse
  recent: -2     // recipe was served recently
});

export const TOP_FRACTION = 0.35;

/**
 * Chance that a slot goes to one of the user's own meals when one fits it. A score
 * bonus is not enough: their ingredients are only guessed, so built-in dishes that
 * match the fridge would always outrank them among 150+ recipes.
 */
export const OWN_MEAL_CHANCE = 0.3;

/**
 * Scores one recipe.
 * @param {object} recipe
 * @param {object} ctx
 * @param {string}  [ctx.phase]             selected phase card tag, e.g. 'high_protein'
 * @param {string[]}[ctx.nutrients]         selected nutrient tags, e.g. ['iron', 'fiber']
 * @param {string[]}[ctx.fridgeIngredients]
 * @param {object[]}[ctx.dayMeals]          recipes already chosen for today
 * @param {string[]}[ctx.recentIds]         ids of recently served recipes
 * @param {() => number} [rng]
 */
export function scoreRecipe(recipe, {
  phase = null,
  nutrients = [],
  fridgeIngredients = [],
  dayMeals = [],
  recentIds = []
} = {}, rng = Math.random) {
  const fridgeHits = matchFridge(recipe, fridgeIngredients);
  const nutrientHits = nutrients.filter((n) => (recipe.nutrients || []).includes(n));
  const zoneRepeats = dayMeals.filter((m) => m.zone === recipe.zone).length;
  const pulseRepeats = recipe.pulse ? dayMeals.filter((m) => m.pulse === recipe.pulse).length : 0;

  const breakdown = {
    random: rng() * WEIGHTS.randomMax,
    phase: phase && recipe.phase.includes(phase) ? WEIGHTS.phase : 0,
    nutrients: nutrientHits.length * WEIGHTS.nutrient,
    fridge: fridgeHits.length * WEIGHTS.fridge,
    repeat: (zoneRepeats + pulseRepeats) * WEIGHTS.repeat,
    recent: recentIds.includes(recipe.id) ? WEIGHTS.recent : 0
  };
  const score = Object.values(breakdown).reduce((a, b) => a + b, 0);
  return { recipe, score, breakdown, fridgeHits, nutrientHits };
}

/** Scores every recipe and sorts them, best first. */
export function rankRecipes(recipes, ctx, rng = Math.random) {
  return recipes.map((r) => scoreRecipe(r, ctx, rng)).sort((a, b) => b.score - a.score);
}

/** Picks at random from the top ~35% of a ranked list (at least one candidate). */
export function pickFromTop(ranked, rng = Math.random) {
  if (!ranked.length) return null;
  const n = Math.max(1, Math.ceil(ranked.length * TOP_FRACTION));
  return ranked[Math.floor(rng() * n)];
}

/**
 * Chooses one meal for a slot.
 * @param {object[]} recipes  the recipe library
 * @param {string}   mealType
 * @param {object}   prefs    { diet, avoid, cookMode, phase, nutrients, fridgeIngredients }
 * @param {object}  [opts]    { dayMeals, recentIds, excludeIds, rng }
 * @returns {object|null} a meal object, or null only if the diet has no recipes left
 */
export function pickMeal(recipes, mealType, prefs, {
  dayMeals = [],
  recentIds = [],
  excludeIds = [],
  rng = Math.random
} = {}) {
  const { recipes: pool, relaxed } = filterRecipes(recipes, {
    diet: prefs.diet,
    mealType: slotPool(mealType),
    cookMode: prefs.cookMode,
    fridgeIngredients: prefs.fridgeIngredients,
    avoid: prefs.avoid,
    excludeIds: [...excludeIds, ...dayMeals.map((m) => m.id)]
  });
  const own = pool.filter((r) => r.custom);
  const useOwn = own.length > 0 && own.length < pool.length && rng() < OWN_MEAL_CHANCE;
  const ranked = rankRecipes(useOwn ? own : pool, { ...prefs, dayMeals, recentIds }, rng);
  const pick = pickFromTop(ranked, rng);
  return pick && { mealType, ...pick, relaxed, sides: [] };
}

/**
 * Builds a day of unique meals, one per slot.
 * @param {object[]} recipes
 * @param {object}   prefs
 * @param {object}  [opts]
 * @param {string[]}[opts.slots]      slot ids in time order (default: the three main meals)
 * @param {object}  [opts.locked]     meal objects to keep, keyed by slot
 * @param {string[]}[opts.recentIds]
 * @param {() => number} [opts.rng]
 * @returns {{breakfast: object, lunch: object, dinner: object}}
 */
export function planDay(recipes, prefs, { slots = MEAL_TYPES, locked = {}, recentIds = [], rng = Math.random } = {}) {
  const chosen = {};
  for (const t of slots) if (locked[t]) chosen[t] = locked[t];
  for (const t of slots) {
    if (chosen[t]) continue;
    const dayMeals = Object.values(chosen).filter(Boolean).map((m) => m.recipe);
    chosen[t] = pickMeal(recipes, t, prefs, { dayMeals, recentIds, rng });
  }
  // Keys in slot (time) order.
  return Object.fromEntries(slots.map((t) => [t, chosen[t]]));
}

/**
 * Re-rolls every unlocked meal. The current day's meals count as recently served,
 * so a shuffle leans towards new dishes.
 * @param {string[]} [opts.lockedTypes] meal types to keep, e.g. ['lunch']
 */
export function shuffleDay(recipes, prefs, currentPlan = {}, {
  slots = Object.keys(currentPlan).length ? Object.keys(currentPlan) : MEAL_TYPES,
  lockedTypes = [],
  recentIds = [],
  rng = Math.random
} = {}) {
  const locked = Object.fromEntries(
    lockedTypes.filter((t) => currentPlan[t]).map((t) => [t, currentPlan[t]])
  );
  const current = Object.values(currentPlan).filter(Boolean).map((m) => m.recipe.id);
  return planDay(recipes, prefs, { slots, locked, recentIds: [...recentIds, ...current], rng });
}

/** Replaces one meal with a different recipe, keeping the others. */
export function swapMeal(recipes, prefs, currentPlan, mealType, {
  recentIds = [],
  rng = Math.random
} = {}) {
  const dayMeals = Object.keys(currentPlan)
    .filter((t) => t !== mealType && currentPlan[t])
    .map((t) => currentPlan[t].recipe);
  const currentId = currentPlan[mealType]?.recipe.id;
  const next = pickMeal(recipes, mealType, prefs, {
    dayMeals,
    recentIds,
    excludeIds: currentId ? [currentId] : [],
    rng
  });
  return { ...currentPlan, [mealType]: next ?? currentPlan[mealType] };
}

/** A fixed mid-value in place of the random part, so a ranked list stays put between renders. */
const STEADY = () => 0.5;

/**
 * Other good dishes for one slot, best first, for the "More dishes" rows.
 * Uses the same filters and scoring as the plan, but the fridge only boosts (it
 * doesn't filter) so there is more to explore. Today's dishes are left out.
 * @returns {object[]} scored entries: { recipe, score, breakdown, fridgeHits, nutrientHits }
 */
export function rankAlternatives(recipes, prefs, plan, mealType, { recentIds = [], excludeIds = [], limit = 8 } = {}) {
  const today = Object.values(plan).filter(Boolean).map((m) => m.recipe);
  const { recipes: pool } = filterRecipes(recipes, {
    diet: prefs.diet,
    mealType: slotPool(mealType),
    cookMode: prefs.cookMode,
    fridgeIngredients: [],
    avoid: prefs.avoid,
    excludeIds: [...today.map((r) => r.id), ...excludeIds]
  });
  const dayMeals = today.filter((r) => r.id !== plan[mealType]?.recipe.id);
  return rankRecipes(pool, { ...prefs, dayMeals, recentIds }, STEADY).slice(0, limit);
}

/**
 * Puts a chosen recipe into one slot. The slot's sides are cleared; the other
 * meals are untouched. Returns the plan unchanged if the recipe is unknown.
 */
export function placeRecipe(recipes, prefs, plan, mealType, recipeId, { recentIds = [] } = {}) {
  const recipe = recipes.find((r) => r.id === recipeId);
  if (!recipe) return plan;
  const dayMeals = Object.keys(plan).filter((t) => t !== mealType).map((t) => plan[t]?.recipe).filter(Boolean);
  const scored = scoreRecipe(recipe, { ...prefs, dayMeals, recentIds }, STEADY);
  return { ...plan, [mealType]: { mealType, ...scored, relaxed: [], sides: [] } };
}
