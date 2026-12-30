/**
 * proteinEngine.ts
 * Pure protein tracking and gap closing.
 * - proteinStatus(): totals, gap and a 0–100% progress value for the ring.
 * - closeGap(): swaps the lowest-protein meals for higher-protein ones, then adds
 *   protein sides, always inside the active diet filter.
 * No DOM access and inputs are never mutated: each call returns a new plan.
 *
 * A meal may carry `sides`: an array of side objects from sides.json.
 * Daily protein counts mains and sides.
 */

import { filterRecipes, allowsDiet, avoidsOk, matchFridge, slotPool } from './filterEngine.ts';
import { scoreRecipe } from './scoringEngine.ts';
import type { Meal, Plan, Prefs, Recipe, Rng, Side, SlotId } from './types.ts';

export interface ProteinStatus {
  total: number;
  target: number;
  gap: number;
  shortfall: number;
  surplus: number;
  percent: number;
  met: boolean;
}

export type GapChange =
  | { type: 'swap'; mealType: SlotId; from: string; to: string; gain: number }
  | { type: 'side'; mealType: SlotId; side: string; gain: number };

/** Protein of one meal: its main recipe plus any sides. */
export function mealProtein(meal: Meal | null | undefined): number {
  if (!meal) return 0;
  return meal.recipe.proteinGrams + (meal.sides || []).reduce((a, s) => a + s.proteinGrams, 0);
}

/** Daily Protein = every meal of the day, the user's added ones too (sides included). */
export function dailyProtein(plan: Plan): number {
  return Object.values(plan).reduce((total, meal) => total + mealProtein(meal), 0);
}

/**
 * Progress against the target slider value.
 * gap = target − total (negative when over target); percent is clamped to 0–100.
 */
export function proteinStatus(plan: Plan, target: number): ProteinStatus {
  const total = dailyProtein(plan);
  const gap = target - total;
  const percent = target > 0 ? Math.min(100, Math.max(0, Math.round((total / target) * 100))) : 100;
  return {
    total,
    target,
    gap,
    shortfall: Math.max(0, gap),
    surplus: Math.max(0, -gap),
    percent,
    met: gap <= 0
  };
}

/**
 * Best higher-protein replacement for one meal, or null.
 * Tries with the fridge filter first, then without it. Diet, avoid, meal type and
 * cook mode are always kept. Among candidates that close the remaining gap, the best-scored one
 * wins; if none closes it, the best-scored of the highest-protein candidates wins.
 */
function bestProteinSwap(recipes: readonly Recipe[], prefs: Prefs, plan: Plan, mealType: SlotId, shortfall: number, recentIds: readonly string[], rng: Rng): Meal | null {
  const slot = plan[mealType];
  if (!slot) return null;
  const current = slot.recipe;
  const dayMeals = Object.entries(plan).filter(([t]) => t !== mealType).map(([, m]) => m.recipe);
  const excludeIds = [current.id, ...dayMeals.map((r) => r.id)];
  const fridgeTiers: (readonly string[])[] = prefs.fridgeIngredients?.length ? [prefs.fridgeIngredients, []] : [[]];

  for (const fridgeIngredients of fridgeTiers) {
    const { recipes: pool, relaxed } = filterRecipes(recipes, {
      diet: prefs.diet,
      mealType: slotPool(mealType),
      cookMode: prefs.cookMode,
      fridgeIngredients,
      avoid: prefs.avoid,
      excludeIds
    });
    if (relaxed.includes('mealType') || relaxed.includes('cookMode')) continue;

    const better = pool.filter((r) => r.proteinGrams > current.proteinGrams);
    if (!better.length) continue;

    const closing = better.filter((r) => r.proteinGrams - current.proteinGrams >= shortfall);
    const maxP = Math.max(...better.map((r) => r.proteinGrams));
    const shortlist = closing.length ? closing : better.filter((r) => r.proteinGrams === maxP);

    const best = shortlist
      .map((r) => scoreRecipe(r, { ...prefs, dayMeals, recentIds }, rng))
      .sort((a, b) => b.score - a.score)[0];
    if (!best) continue;
    return {
      mealType,
      ...best,
      relaxed,
      sides: slot.sides || [],
      swappedForProtein: true
    };
  }
  return null;
}

/**
 * Side that best fits the remaining gap for one meal, or null.
 * Prefers the smallest side that closes the gap, otherwise the largest one, with a
 * bonus for sides that use a fridge item. Never repeats a side in the day, and never
 * puts two sides of the same group (e.g. two curds) on one meal.
 */
function pickSide(sides: readonly Side[], prefs: Prefs, meal: Meal, mealType: SlotId, shortfall: number, usedIds: readonly string[], rng: Rng): Side | null {
  const onMeal = meal.sides || [];
  const candidates = sides.filter((s) =>
    allowsDiet(prefs.diet, s.diet) &&
    avoidsOk(s, prefs.avoid) &&
    s.mealType.includes(slotPool(mealType)) &&
    !usedIds.includes(s.id) &&
    !onMeal.some((x) => x.group === s.group)
  );
  if (!candidates.length) return null;
  const value = (s: Side) =>
    (s.proteinGrams >= shortfall ? 100 - (s.proteinGrams - shortfall) : s.proteinGrams) +
    (matchFridge(s, prefs.fridgeIngredients || []).length ? 5 : 0) +
    rng();
  return candidates
    .map((s) => ({ s, v: value(s) }))
    .sort((a, b) => b.v - a.v)[0]?.s ?? null;
}

/**
 * Pushes the plan toward the protein target.
 * 1. Up to `maxSwaps` times: take unlocked meals from lowest protein up and swap the
 *    first one that has a higher-protein alternative in the active diet.
 * 2. While still short: add sides, filling the meal with the fewest sides first,
 *    up to `maxSidesPerMeal` each.
 * Locked meals are never changed.
 *
 * For a lighter automatic fit after a shuffle, call with { maxSwaps: 1, maxSidesPerMeal: 1 }.
 *
 * `plan` holds meals keyed by slot (main meals and any added); `target` is the
 * protein goal in grams (the slider value).
 */
export function closeGap(recipes: readonly Recipe[], sides: readonly Side[], prefs: Prefs, plan: Plan, target: number, {
  lockedTypes = [],
  recentIds = [],
  maxSwaps = 3,
  maxSidesPerMeal = 2,
  rng = Math.random
}: {
  lockedTypes?: readonly SlotId[];
  recentIds?: readonly string[];
  maxSwaps?: number;
  maxSidesPerMeal?: number;
  rng?: Rng;
} = {}): { plan: Plan; changes: GapChange[]; status: ProteinStatus } {
  let next: Plan = { ...plan };
  const changes: GapChange[] = [];
  const shortfall = () => Math.max(0, target - dailyProtein(next));
  const free = Object.keys(next).filter((t) => next[t] && !lockedTypes.includes(t));

  for (let n = 0; n < maxSwaps && shortfall() > 0; n++) {
    const lowestFirst = [...free].sort((a, b) => mealProtein(next[a]) - mealProtein(next[b]));
    let swapped = false;
    for (const t of lowestFirst) {
      const meal = bestProteinSwap(recipes, prefs, next, t, shortfall(), recentIds, rng);
      if (!meal) continue;
      changes.push({
        type: 'swap',
        mealType: t,
        from: next[t].recipe.id,
        to: meal.recipe.id,
        gain: meal.recipe.proteinGrams - next[t].recipe.proteinGrams
      });
      next = { ...next, [t]: meal };
      swapped = true;
      break;
    }
    if (!swapped) break;
  }

  const open = new Set(free);
  while (shortfall() > 0 && open.size) {
    const t = [...open].sort((a, b) =>
      (next[a].sides || []).length - (next[b].sides || []).length ||
      mealProtein(next[a]) - mealProtein(next[b])
    )[0];
    if ((next[t].sides || []).length >= maxSidesPerMeal) {
      open.delete(t);
      continue;
    }
    const usedIds = Object.values(next).flatMap((m) => (m?.sides || []).map((s) => s.id));
    const side = pickSide(sides, prefs, next[t], t, shortfall(), usedIds, rng);
    if (!side) {
      open.delete(t);
      continue;
    }
    next = { ...next, [t]: { ...next[t], sides: [...(next[t].sides || []), side] } };
    changes.push({ type: 'side', mealType: t, side: side.id, gain: side.proteinGrams });
  }

  return { plan: next, changes, status: proteinStatus(next, target) };
}
