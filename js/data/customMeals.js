/**
 * customMeals.js
 * Storage for the user's own meals. Only what the user typed is stored:
 * { id, name, mealType[], diet|null, proteinGrams|null, recipe?: string, createdAt }.
 * `recipe` is the user's own free text, one step per line.
 * Everything else (ingredients, allergens, zone…) is worked out by inferEngine when
 * the library loads, so better rules apply to meals saved earlier too.
 * Kept in this browser's localStorage, like the rest of the settings.
 */

const KEY = 'thali.customMeals.v1';

export function loadCustomMeals() {
  try {
    const list = JSON.parse(localStorage.getItem(KEY));
    if (!Array.isArray(list)) return [];
    return list.filter((m) =>
      m && typeof m.id === 'string' && typeof m.name === 'string' && m.name.trim() &&
      Array.isArray(m.mealType) && m.mealType.length
    );
  } catch {
    return [];
  }
}

/** @returns {boolean} false if the browser refused to store them */
export function saveCustomMeals(list) {
  try {
    localStorage.setItem(KEY, JSON.stringify(list));
    return true;
  } catch {
    return false;
  }
}

export const newMealId = () =>
  `custom_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
