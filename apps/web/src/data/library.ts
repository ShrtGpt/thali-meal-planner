/**
 * library.ts
 * The single place the app gets its recipe and side data from.
 * Today it bundles the catalog from /data and adds the user's own dishes from this
 * browser. When the API serves the catalog, change only this module and keep the
 * returned shape: { recipes, sides, vocabulary }.
 */

import { buildCustomRecipe, buildVocabulary } from '@thali/engine';
import type { Recipe, Side } from '@thali/engine';
import { loadCustomDishes } from './customDishes.ts';

export interface Library {
  recipes: Recipe[];
  sides: Side[];
  vocabulary: string[];
}

export async function loadLibrary(): Promise<Library> {
  // Loaded on demand so the catalog is its own cacheable file, not part of the app code.
  const [{ default: builtIn }, { default: sides }] = await Promise.all([
    import('../../../../data/recipes.json'),
    import('../../../../data/sides.json')
  ]);
  const recipes = builtIn as Recipe[];
  const sideList = sides as Side[];
  const vocabulary = buildVocabulary(recipes, sideList);
  const custom = loadCustomDishes().map((m) => buildCustomRecipe(m, vocabulary));
  return { recipes: [...recipes, ...custom], sides: sideList, vocabulary };
}
