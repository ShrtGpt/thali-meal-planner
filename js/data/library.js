/**
 * library.js
 * The single place the app gets its recipe and side data from.
 * Today it reads the bundled JSON files and adds the user's own meals from this
 * browser. To move to a backend (REST, Supabase…), change only this module and keep
 * the returned shape: { recipes, sides, vocabulary }.
 */

import { buildCustomRecipe } from '../engine/inferEngine.js';
import { loadCustomMeals } from './customMeals.js';

const BASE = new URL('./', import.meta.url);

async function getJson(file) {
  const res = await fetch(new URL(file, BASE));
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  return res.json();
}

/** Every ingredient tag in the built-in data, most common first. */
export function buildVocabulary(recipes, sides) {
  const count = new Map();
  for (const x of [...recipes, ...sides]) {
    for (const g of x.ingredients) count.set(g, (count.get(g) || 0) + 1);
  }
  return [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([g]) => g);
}

/** @returns {Promise<{recipes: object[], sides: object[], vocabulary: string[]}>} */
export async function loadLibrary() {
  const [builtIn, sides] = await Promise.all([getJson('recipes.json'), getJson('sides.json')]);
  const vocabulary = buildVocabulary(builtIn, sides);
  const custom = loadCustomMeals().map((m) => buildCustomRecipe(m, vocabulary));
  return { recipes: [...builtIn, ...custom], sides, vocabulary };
}
