/**
 * types.ts
 * Shapes shared by the engine, the web app and (later) the API. All plain JSON, so a
 * plan or a profile can be stored, sent over the network or synced as is.
 */

export type Diet = 'vegan' | 'veg' | 'eggetarian' | 'non-veg';
export type CookMode = 'quick' | 'standard' | 'slow';
/** Meal type tags a recipe can carry. Plan slots map onto these (see slotPool). */
export type MealType = 'breakfast' | 'lunch' | 'dinner' | 'snack';
export type MainMeal = 'breakfast' | 'lunch' | 'dinner';
export type Zone = 'grain' | 'pulse' | 'sabzi' | 'protein_main';
/** A filter dropped to fill a slot. */
export type Relaxed = 'fridge' | 'cookMode' | 'mealType';

/** A plan slot: one of the main meals, or the id of a meal the user added ("slot_…"). */
export type SlotId = string;

export interface Recipe {
  id: string;
  name: string;
  mealType: MealType[];
  diet: Diet;
  /** null for the user's own dishes: they fit every cook-time setting. */
  cookMode: CookMode | null;
  proteinGrams: number;
  ingredients: string[];
  phase: string[];
  zone: Zone;
  steps: string[];
  cookMinutes: number | null;
  region: string | null;
  pulse: string | null;
  nutrients: string[];
  /** Allergen and "don't eat" tags, e.g. ['gluten', 'onion_garlic']. */
  contains: string[];
  custom?: boolean;
}

export interface Side {
  id: string;
  name: string;
  serving: string;
  diet: Diet;
  mealType: MealType[];
  proteinGrams: number;
  ingredients: string[];
  group: string;
  contains: string[];
}

export interface Prefs {
  diet: Diet;
  avoid: string[];
  cookMode: CookMode | null;
  phase: string | null;
  nutrients: string[];
  fridgeIngredients: string[];
}

export interface ScoreBreakdown {
  random: number;
  phase: number;
  nutrients: number;
  fridge: number;
  repeat: number;
  recent: number;
}

export interface Scored {
  recipe: Recipe;
  score: number;
  breakdown: ScoreBreakdown | null;
  fridgeHits: string[];
  nutrientHits: string[];
}

export interface Meal extends Scored {
  mealType: SlotId;
  relaxed: Relaxed[];
  sides: Side[];
  swappedForProtein?: boolean;
}

/** One day's meals keyed by slot id, in time order. */
export type Plan = Record<SlotId, Meal>;

/** What the user typed for one of their own dishes. */
export interface CustomDish {
  id: string;
  name: string;
  mealType: MealType[];
  diet?: Diet | null;
  proteinGrams?: number | null;
  /** Free text, one step per line. */
  recipe?: string;
  createdAt?: string;
}

export type Rng = () => number;
