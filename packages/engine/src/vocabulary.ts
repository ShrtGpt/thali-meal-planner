/**
 * vocabulary.ts
 * Every ingredient tag in the built-in data, most common first. Used for fridge
 * autocomplete and to spot ingredients in a user's own dish.
 */

import type { Recipe, Side } from './types.ts';

export function buildVocabulary(recipes: readonly Pick<Recipe, 'ingredients'>[], sides: readonly Pick<Side, 'ingredients'>[]): string[] {
  const count = new Map<string, number>();
  for (const x of [...recipes, ...sides]) {
    for (const g of x.ingredients) count.set(g, (count.get(g) || 0) + 1);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([g]) => g);
}
