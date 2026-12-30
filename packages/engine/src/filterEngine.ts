/**
 * filterEngine.ts
 * Pure filtering for the recipe library: diet, meal type, cook mode and fridge
 * ingredients, with step-by-step relaxation so a slot is never left empty.
 * No DOM access and no shared state: every function takes its inputs as arguments.
 */

import type { CookMode, Diet, MainMeal, MealType, Recipe, Relaxed, SlotId } from './types.ts';

export const MEAL_TYPES: readonly MainMeal[] = ['breakfast', 'lunch', 'dinner'];
export const SNACK = 'snack' satisfies MealType;

/**
 * The recipe meal type a plan slot draws from. A plan always has the three main
 * meals; any other slot is one the user added (e.g. "Evening snack" at 5:30 pm),
 * and those draw from snack dishes.
 */
export const isMainMeal = (slot: SlotId): slot is MainMeal => (MEAL_TYPES as readonly string[]).includes(slot);
export const slotPool = (slot: SlotId): MealType => (isMainMeal(slot) ? slot : SNACK);

/** Diet modes, each one including every mode before it. */
export const DIET_MODES: readonly Diet[] = ['vegan', 'veg', 'eggetarian', 'non-veg'];
const DIET_RANK: Record<string, number> = Object.fromEntries(DIET_MODES.map((d, i) => [d, i]));

/** Cook modes, each one including every faster mode. */
export const COOK_MODES: readonly CookMode[] = ['quick', 'standard', 'slow'];
const COOK_RANK: Record<string, number> = Object.fromEntries(COOK_MODES.map((c, i) => [c, i]));

/** Order in which filters are dropped when nothing matches. Diet is never relaxed. */
export const RELAX_ORDER: readonly Relaxed[] = ['fridge', 'cookMode', 'mealType'];

/** True when a recipe tagged `recipeDiet` may be served in diet mode `mode`. */
export function allowsDiet(mode: string, recipeDiet: string): boolean {
  if (!(mode in DIET_RANK)) throw new Error(`Unknown diet mode: ${mode}`);
  return recipeDiet in DIET_RANK && DIET_RANK[recipeDiet] <= DIET_RANK[mode];
}

/**
 * True when an item (recipe or side) contains none of the avoided tags.
 * Tags (allergens and "don't eat" items) are listed in inferEngine.ts. Like diet,
 * avoid is a hard rule: it is never relaxed.
 */
export function avoidsOk(item: { contains?: string[] }, avoid: readonly string[] = []): boolean {
  return !avoid.length || !(item.contains || []).some((tag) => avoid.includes(tag));
}

/**
 * True when a recipe's cook mode fits the selected one. A null selected mode allows
 * all, and a recipe with no cook mode (a user's own meal) fits every setting.
 */
export function allowsCookMode(mode: CookMode | null | undefined, recipeCookMode: CookMode | null | undefined): boolean {
  if (!mode || !recipeCookMode) return true;
  if (!(mode in COOK_RANK)) throw new Error(`Unknown cook mode: ${mode}`);
  return COOK_RANK[recipeCookMode] <= COOK_RANK[mode];
}

// Common Hindi and regional names mapped to the ingredient tags used in recipes.json.
const SYNONYMS: Record<string, string> = {
  palak: 'spinach', dahi: 'curd', yogurt: 'curd', yoghurt: 'curd', aloo: 'potato',
  gobi: 'cauliflower', bhindi: 'okra', ladyfinger: 'okra', matar: 'peas', mutter: 'peas',
  tamatar: 'tomato', pyaz: 'onion', pyaaz: 'onion', kanda: 'onion', besan: 'gram flour',
  chawal: 'rice', anda: 'egg', ande: 'egg', eggs: 'egg', baingan: 'brinjal',
  eggplant: 'brinjal', aubergine: 'brinjal', 'bell pepper': 'capsicum',
  'shimla mirch': 'capsicum', methi: 'fenugreek', lauki: 'bottle gourd',
  dudhi: 'bottle gourd', chole: 'chickpeas', chana: 'chickpeas', rajma: 'kidney beans',
  atta: 'whole wheat flour', roti: 'whole wheat flour', chapati: 'whole wheat flour',
  sooji: 'semolina', suji: 'semolina', rava: 'semolina', dhaniya: 'coriander',
  cilantro: 'coriander', adrak: 'ginger', lehsun: 'garlic', haldi: 'turmeric',
  nimbu: 'lemon', kheera: 'cucumber', gajar: 'carrot', makai: 'corn', bhutta: 'corn',
  doodh: 'milk', mirchi: 'chili', chilli: 'chili', murgh: 'chicken', murgi: 'chicken',
  machli: 'fish', machhi: 'fish', mach: 'fish', jhinga: 'prawns', shrimp: 'prawns',
  gosht: 'mutton', lamb: 'mutton', goat: 'mutton', keema: 'mince', kheema: 'mince',
  greens: 'spinach', 'green peas': 'peas', 'fresh peas': 'peas', 'frozen peas': 'peas',
  'hara matar': 'peas', mattar: 'peas'
};

/** Alias -> ingredient tag pairs (Hindi and other names), for autocomplete. */
export const INGREDIENT_ALIASES = Object.freeze({ ...SYNONYMS });

const singular = (w: string): string =>
  w.length > 3 ? w.replace(/oes$/, 'o').replace(/ies$/, 'y').replace(/s$/, '') : w;

/** Lowercases, maps synonyms and singularises each word: "Tomatoes" becomes "tomato". */
export function normalizeIngredient(text: unknown): string {
  let s = String(text).toLowerCase().replace(/[^a-z\s-]/g, ' ').replace(/\s+/g, ' ').trim();
  s = SYNONYMS[s] || s;
  return s.split(' ').map(singular).join(' ');
}

/** Whole-word match in either direction: "rice" matches "basmati rice", "chicken mince" matches "chicken". */
function ingredientsMatch(recipeIngredient: string, fridgeItem: string): boolean {
  const a = ` ${normalizeIngredient(recipeIngredient)} `;
  const b = ` ${normalizeIngredient(fridgeItem)} `;
  return b.trim() !== '' && (a.includes(b) || b.includes(a));
}

/** The fridge items (as the user typed them) that this recipe uses. */
export function matchFridge(recipe: { ingredients: string[] }, fridgeIngredients: readonly string[] = []): string[] {
  return fridgeIngredients.filter((item) =>
    recipe.ingredients.some((ing) => ingredientsMatch(ing, item))
  );
}

/**
 * Filters the library for one meal slot.
 * Fridge is a soft filter: if any candidate uses a fridge item, only those are kept;
 * otherwise the fridge filter is dropped first. If the slot is still empty, cook mode
 * is dropped, then meal type. Diet and avoid are never relaxed.
 *
 * Returns the candidates and the filters that were dropped.
 */
export interface FilterOptions {
  diet: Diet;
  mealType: MealType;
  /** null = any */
  cookMode?: CookMode | null;
  /** what the user has at home */
  fridgeIngredients?: readonly string[];
  /** tags to rule out, e.g. ['soy'] */
  avoid?: readonly string[];
  /** recipe ids that must not be returned */
  excludeIds?: readonly string[];
}

export function filterRecipes(recipes: readonly Recipe[], {
  diet,
  mealType,
  cookMode = null,
  fridgeIngredients = [],
  avoid = [],
  excludeIds = []
}: FilterOptions): { recipes: Recipe[]; relaxed: Relaxed[] } {
  const exclude = new Set(excludeIds);
  const relaxed: Relaxed[] = [];
  const base = recipes.filter((r) =>
    allowsDiet(diet, r.diet) && avoidsOk(r, avoid) && !exclude.has(r.id));
  const forMeal = base.filter((r) => r.mealType.includes(mealType));

  let pool = forMeal.filter((r) => allowsCookMode(cookMode, r.cookMode));
  const fridgeMatches = pool.filter((r) => matchFridge(r, fridgeIngredients).length);

  if (fridgeIngredients.length && !fridgeMatches.length) relaxed.push('fridge');
  else if (fridgeMatches.length) {
    // The user's own meals stay in: their ingredients are only guessed from the name,
    // so a fridge filter would almost always hide them.
    const own = pool.filter((r) => r.custom && !fridgeMatches.includes(r));
    return { recipes: [...fridgeMatches, ...own], relaxed };
  }

  if (!pool.length && cookMode) {
    pool = forMeal;
    relaxed.push('cookMode');
  }
  if (!pool.length) {
    pool = base;
    relaxed.push('mealType');
  }
  return { recipes: pool, relaxed };
}
