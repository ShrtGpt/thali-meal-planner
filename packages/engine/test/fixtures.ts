import { readFileSync } from 'node:fs';
import type { Prefs, Recipe, Side } from '../src/index.ts';

const read = <T>(file: string): T => JSON.parse(readFileSync(new URL(`../../../data/${file}`, import.meta.url), 'utf8'));

export const RECIPES = read<Recipe[]>('recipes.json');
export const SIDES = read<Side[]>('sides.json');
export const MAIN = ['breakfast', 'lunch', 'dinner'] as const;

export const prefs = (p: Partial<Prefs> = {}): Prefs => ({
  diet: 'veg', avoid: [], cookMode: 'standard', phase: 'high_protein', nutrients: ['iron'], fridgeIngredients: [], ...p
});
