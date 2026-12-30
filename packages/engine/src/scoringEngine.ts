/**
 * scoringEngine.ts
 * Pure scoring and selection: scores each candidate, then picks at random from the
 * top 35% so every shuffle feels different but still fits the user's settings.
 * Randomness comes from an injectable `rng` (default Math.random) so results can be
 * reproduced in tests. No DOM access, and inputs are never mutated.
 *
 * A meal object, as returned by pickMeal / planDay, is plain JSON:
 * { mealType, recipe, score, breakdown, fridgeHits, nutrientHits, relaxed, sides }
 * (`sides` starts empty; proteinEngine adds side objects to it.)
 */

import { MEAL_TYPES, filterRecipes, matchFridge, slotPool } from './filterEngine.ts';
import type { Meal, Plan, Prefs, Recipe, Rng, ScoreBreakdown, Scored, SlotId } from './types.ts';

/** What scoring looks at. `dayMeals` only needs zone and pulse, so partial recipes work in tests. */
export interface ScoreContext {
  phase?: string | null;
  nutrients?: readonly string[];
  fridgeIngredients?: readonly string[];
  dayMeals?: readonly Pick<Recipe, 'zone' | 'pulse'>[];
  recentIds?: readonly string[];
}

export interface PlanOptions {
  recentIds?: readonly string[];
  rng?: Rng;
}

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
 * ctx.phase is the selected phase card tag (e.g. 'high_protein'), ctx.dayMeals the
 * recipes already chosen for today, ctx.recentIds the recently served recipe ids.
 */
export function scoreRecipe(recipe: Recipe, {
  phase = null,
  nutrients = [],
  fridgeIngredients = [],
  dayMeals = [],
  recentIds = []
}: ScoreContext = {}, rng: Rng = Math.random): Scored & { breakdown: ScoreBreakdown } {
  const fridgeHits = matchFridge(recipe, fridgeIngredients);
  const nutrientHits = nutrients.filter((n) => (recipe.nutrients || []).includes(n));
  const zoneRepeats = dayMeals.filter((m) => m.zone === recipe.zone).length;
  const pulseRepeats = recipe.pulse ? dayMeals.filter((m) => m.pulse === recipe.pulse).length : 0;

  const breakdown: ScoreBreakdown = {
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
export function rankRecipes(recipes: readonly Recipe[], ctx: ScoreContext, rng: Rng = Math.random) {
  return recipes.map((r) => scoreRecipe(r, ctx, rng)).sort((a, b) => b.score - a.score);
}

/** Picks at random from the top ~35% of a ranked list (at least one candidate). */
export function pickFromTop<T>(ranked: readonly T[], rng: Rng = Math.random): T | null {
  if (!ranked.length) return null;
  const n = Math.max(1, Math.ceil(ranked.length * TOP_FRACTION));
  return ranked[Math.floor(rng() * n)] ?? null;
}

/**
 * Chooses one meal for a slot.
 * Returns null only if the diet and avoid list leave no recipes at all.
 */
export function pickMeal(recipes: readonly Recipe[], mealType: SlotId, prefs: Prefs, {
  dayMeals = [],
  recentIds = [],
  excludeIds = [],
  rng = Math.random
}: PlanOptions & { dayMeals?: readonly Recipe[]; excludeIds?: readonly string[] } = {}): Meal | null {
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
 * Builds a day of unique meals, one per slot, keyed in slot (time) order.
 * `slots` defaults to the three main meals; `locked` holds meals to keep, by slot.
 * A slot nothing fits is left out of the plan.
 */
export function planDay(recipes: readonly Recipe[], prefs: Prefs, {
  slots = MEAL_TYPES,
  locked = {},
  recentIds = [],
  rng = Math.random
}: PlanOptions & { slots?: readonly SlotId[]; locked?: Partial<Plan> } = {}): Plan {
  const chosen: Plan = {};
  for (const t of slots) {
    const keep = locked[t];
    if (keep) chosen[t] = keep;
  }
  for (const t of slots) {
    if (chosen[t]) continue;
    const dayMeals = Object.values(chosen).map((m) => m.recipe);
    const meal = pickMeal(recipes, t, prefs, { dayMeals, recentIds, rng });
    if (meal) chosen[t] = meal;
  }
  const plan: Plan = {};
  for (const t of slots) if (chosen[t]) plan[t] = chosen[t];
  return plan;
}

/**
 * Re-rolls every unlocked meal. The current day's meals count as recently served,
 * so a shuffle leans towards new dishes. `lockedTypes` are slots to keep, e.g. ['lunch'].
 */
export function shuffleDay(recipes: readonly Recipe[], prefs: Prefs, currentPlan: Plan = {}, {
  slots = Object.keys(currentPlan).length ? Object.keys(currentPlan) : MEAL_TYPES,
  lockedTypes = [],
  recentIds = [],
  rng = Math.random
}: PlanOptions & { slots?: readonly SlotId[]; lockedTypes?: readonly SlotId[] } = {}): Plan {
  const locked: Plan = {};
  for (const t of lockedTypes) {
    const keep = currentPlan[t];
    if (keep) locked[t] = keep;
  }
  const current = Object.values(currentPlan).map((m) => m.recipe.id);
  return planDay(recipes, prefs, { slots, locked, recentIds: [...recentIds, ...current], rng });
}

/** Replaces one meal with a different recipe, keeping the others. */
export function swapMeal(recipes: readonly Recipe[], prefs: Prefs, currentPlan: Plan, mealType: SlotId, {
  recentIds = [],
  rng = Math.random
}: PlanOptions = {}): Plan {
  const dayMeals = Object.entries(currentPlan)
    .filter(([t]) => t !== mealType)
    .map(([, m]) => m.recipe);
  const current = currentPlan[mealType];
  const next = pickMeal(recipes, mealType, prefs, {
    dayMeals,
    recentIds,
    excludeIds: current ? [current.recipe.id] : [],
    rng
  });
  const meal = next ?? current;
  return meal ? { ...currentPlan, [mealType]: meal } : currentPlan;
}

/** A fixed mid-value in place of the random part, so a ranked list stays put between renders. */
const STEADY: Rng = () => 0.5;

/**
 * Other good dishes for one slot, best first, for the "More dishes" rows.
 * Uses the same filters and scoring as the plan, but the fridge only boosts (it
 * doesn't filter) so there is more to explore. Today's dishes are left out.
 */
export function rankAlternatives(recipes: readonly Recipe[], prefs: Prefs, plan: Plan, mealType: SlotId, {
  recentIds = [],
  excludeIds = [],
  limit = 8
}: { recentIds?: readonly string[]; excludeIds?: readonly string[]; limit?: number } = {}): Scored[] {
  const today = Object.values(plan).map((m) => m.recipe);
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
export function placeRecipe(recipes: readonly Recipe[], prefs: Prefs, plan: Plan, mealType: SlotId, recipeId: string, {
  recentIds = []
}: { recentIds?: readonly string[] } = {}): Plan {
  const recipe = recipes.find((r) => r.id === recipeId);
  if (!recipe) return plan;
  const dayMeals = Object.entries(plan).filter(([t]) => t !== mealType).map(([, m]) => m.recipe);
  const scored = scoreRecipe(recipe, { ...prefs, dayMeals, recentIds }, STEADY);
  return { ...plan, [mealType]: { mealType, ...scored, relaxed: [], sides: [] } };
}
