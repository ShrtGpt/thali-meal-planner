/**
 * customDishes.ts
 * Storage for the user's own dishes. Only what the user typed is stored:
 * { id, name, mealType[], diet|null, proteinGrams|null, recipe?: string, createdAt }.
 * `recipe` is the user's own free text, one step per line.
 * Everything else (ingredients, allergens, zone…) is worked out by the engine's
 * inferEngine when the library loads, so better rules apply to dishes saved earlier too.
 * Kept in this browser's localStorage, like the rest of the settings.
 */

import type { CustomDish } from '@thali/engine';

// The key predates the rename to "dishes"; changing it would hide saved dishes.
const KEY = 'thali.customMeals.v1';

const isDish = (m: unknown): m is CustomDish => {
  const d = m as CustomDish | null;
  return !!d && typeof d.id === 'string' && typeof d.name === 'string' && !!d.name.trim() &&
    Array.isArray(d.mealType) && d.mealType.length > 0;
};

export function loadCustomDishes(): CustomDish[] {
  try {
    const list: unknown = JSON.parse(localStorage.getItem(KEY) ?? 'null');
    return Array.isArray(list) ? list.filter(isDish) : [];
  } catch {
    return [];
  }
}

/** Returns false if the browser refused to store them. */
export function saveCustomDishes(list: readonly CustomDish[]): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export const newDishId = (): string =>
  `custom_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
