/**
 * inferEngine.ts
 * Pure text rules that read a dish's name, ingredients or steps and work out what is
 * in it. Used two ways:
 * - to tag the built-in library with `contains` (allergens and "don't eat" items);
 * - to fill in a user's own meal from just its name (diet, protein, ingredients, tags).
 * No DOM access and no storage.
 */

import { normalizeIngredient } from './filterEngine.ts';
import type { CustomDish, Diet, Recipe } from './types.ts';

/** Allergy tags (strict filters), close to the FSSAI allergen list. */
export const ALLERGENS: readonly (readonly [tag: string, label: string])[] = [
  ['gluten', 'Gluten'], ['dairy', 'Dairy'], ['egg', 'Egg'], ['peanut', 'Peanuts'],
  ['treenut', 'Tree nuts'], ['soy', 'Soya'], ['sesame', 'Sesame'], ['mustard', 'Mustard'],
  ['fish', 'Fish'], ['shellfish', 'Shellfish']
];

/** Things people simply don't eat (also strict, but not medical). */
export const DONT_EAT: readonly (readonly [tag: string, label: string])[] = [
  ['mushroom', 'Mushroom'], ['onion_garlic', 'Onion & garlic'], ['brinjal', 'Brinjal']
];

// Phrases that would trip a rule but don't contain the item, removed before matching.
const NOT_DAIRY = /\b(coconut milk|coconut cream|soy milk|soy curd|peanut butter|oil or ghee|ghee or oil|oil or butter|butter or oil|ghee or mustard oil)\b/g;
const GLUTEN_FREE_FLOURS = '(?:rice|gram|ragi|jowar|maize|bajra|puttu|corn|chickpea)';
const GLUTEN_FREE_ROTIS = '(?:makki|bajra|jowar|ragi|maize)';

const RULES: Record<string, RegExp> = {
  gluten: new RegExp(
    String.raw`\b(?:whole wheat|wheat|atta|maida|semolina|rava|sooji|suji|dalia|broken wheat|pasta|bread|breadcrumbs|toast|pav|sandwich|chapatis?|parathas?|thepla|naan|kulcha|luchi|puri|oats|barley|hing|asafoetida|soy sauce|seitan|baati|dhokli|litti|thalipeeth|rolls?|wraps?|frankie|momos?|noodles|chowmein|hakka|manchurian|samosas?|kachori|bhature|bhatura|chole bhature|pizza|burgers?|biscuits?|cake|khakhra|mathri|vermicelli|seviyan|semiya)\b` +
    String.raw`|(?<!${GLUTEN_FREE_FLOURS} )\bflour\b|(?<!${GLUTEN_FREE_ROTIS} )\brotis?\b`),
  dairy: /\b(curd|dahi|yogurt|milk|ghee|butter|buttered|paneer|cream|malai|khoa|cheese|raita|chaas|buttermilk|lassi)\b/,
  egg: /\b(eggs?|egg white|mayonnaise|omelettes?|akuri|anda)\b/,
  peanut: /\b(peanuts?|groundnuts?|peanut butter|chikki)\b/,
  treenut: /\b(cashews?|walnuts?|almonds?|pistachios?|kaju|badam|nuts)\b/,
  soy: /\b(tofu|soya|soy)\b/,
  sesame: /\b(sesame|til)\b/,
  mustard: /\b(mustard|panch phoron|kasundi|sarson)\b/,
  fish: /\b(fish|rohu|seer|kingfish|machh?li|macher)\b/,
  shellfish: /\b(prawns?|shrimps?|crabs?|lobsters?|jhinga)\b/,
  mushroom: /\bmushrooms?\b/,
  onion_garlic: /\b(onions?|garlic|shallots?|spring onions?|ginger-garlic|leeks?|chives|pyaz|kanda|lehsun)\b/,
  brinjal: /\b(brinjal|baingan|eggplant|aubergine|vangi)\b/
};

/** Tags found in a block of text, in ALLERGENS then DONT_EAT order. */
export function inferContains(text: unknown): string[] {
  const t = ` ${String(text).toLowerCase()} `;
  const dairyText = t.replace(NOT_DAIRY, ' ');
  return [...ALLERGENS, ...DONT_EAT]
    .map(([tag]) => tag)
    .filter((tag) => RULES[tag]?.test(tag === 'dairy' ? dairyText : t));
}

/* ---------- a user's own meal, from its name ---------- */

const MEAT = /\b(chicken|murgh|murg|mutton|gosht|lamb|goat|keema|kheema|fish|machli|macher|prawns?|shrimps?|jhinga|crab|meat|beef|pork|bacon|ham|salami|sausages?|nihari|biryani chicken)\b/;
const EGG = /\b(eggs?|anda|ande|omelettes?|omelets?|akuri)\b/;
const DAIRY = /\b(paneer|curd|dahi|ghee|butter|malai|kheer|raita|cheese|milk|lassi|kadhi|shrikhand|rabri|khoa|cream)\b/;

/** Diet guessed from a dish name. Unknown dishes default to 'veg', never 'vegan'. */
export function inferDiet(name: string): Diet {
  const n = name.toLowerCase();
  if (MEAT.test(n)) return 'non-veg';
  if (EGG.test(n)) return 'eggetarian';
  if (DAIRY.test(n)) return 'veg';
  return 'veg';
}

const PROTEIN_HINTS: readonly (readonly [RegExp, number])[] = [
  [/\b(chicken|murgh|mutton|gosht|lamb|meat|nihari)\b/, 28],
  [/\b(fish|machli|macher)\b/, 26],
  [/\b(keema|kheema|prawns?|jhinga|shrimps?)\b/, 24],
  [/\b(soya|chaap)\b/, 22],
  [/\b(paneer|tofu)\b/, 18],
  [/\b(eggs?|anda|omelettes?|akuri)\b/, 14],
  [/\b(rajma|chole|chana|lobia|dal|daal|lentils?|moong|masoor|sprouts?|besan|sattu|usal|misal)\b/, 12],
  [/\b(curd|dahi|kadhi|raita|milk|lassi)\b/, 9]
];

/** Rough protein per serving from the name: the richest keyword wins, otherwise 8 g. */
export function inferProtein(name: string): number {
  const n = name.toLowerCase();
  return PROTEIN_HINTS.reduce((best, [re, g]) => (re.test(n) ? Math.max(best, g) : best), 8);
}

/**
 * Ingredient tags spotted in the name, using the library's vocabulary and the Hindi
 * synonyms in filterEngine: "Aloo matar" gives ['potato', 'peas'].
 */
export function inferIngredients(name: string, vocabulary: readonly string[]): string[] {
  const words = name.toLowerCase().split(/[^a-z]+/).filter(Boolean);
  const text = ` ${words.map((w) => normalizeIngredient(w)).join(' ')} ${normalizeIngredient(name)} `;
  return vocabulary.filter((v) => text.includes(` ${normalizeIngredient(v)} `));
}

const PULSE_WORDS = /\b(dal|daal|chana|chole|rajma|lobia|sambar|sprouts?|usal|misal|kadhi|moong|masoor)\b/;
const SABZI_WORDS = /\b(sabzi|subzi|bhaji|bharta|aloo|gobi|bhindi|baingan|saag|palak|matar|mushroom|lauki|tinda|karela)\b/;

/**
 * Builds a full recipe object for a user's meal. Only `name` and `mealType` are
 * required; `diet` and `proteinGrams` may be given to override the guesses.
 * `recipe` is optional free text, one step per line. When given, its lines become
 * the steps, and ingredients, allergens and diet are read from it as well as the name
 * (an egg in the steps makes the dish eggetarian). Protein still comes from the name,
 * so a passing "a splash of milk" doesn't inflate it.
 */
export function splitSteps(text: unknown): string[] {
  return String(text || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:\d+\s*[.):-]|[-*•])\s*/, '').trim())
    .filter(Boolean);
}

export function buildCustomRecipe(meal: CustomDish, vocabulary: readonly string[] = []): Recipe {
  const name = meal.name.trim();
  const n = name.toLowerCase();
  const steps = splitSteps(meal.recipe);
  const text = [name, ...steps].join(' | ');
  const diet = meal.diet || inferDiet(text);
  const proteinGrams = typeof meal.proteinGrams === 'number' && Number.isFinite(meal.proteinGrams) ? meal.proteinGrams : inferProtein(name);
  return {
    id: meal.id,
    name,
    mealType: meal.mealType,
    diet,
    cookMode: null,          // fits every cook-time setting
    proteinGrams,
    ingredients: inferIngredients(text, vocabulary),
    phase: proteinGrams >= 15 ? ['high_protein'] : [],
    zone: proteinGrams >= 15 ? 'protein_main' : PULSE_WORDS.test(n) ? 'pulse' : SABZI_WORDS.test(n) ? 'sabzi' : 'grain',
    steps,
    cookMinutes: null,
    region: null,
    pulse: null,
    nutrients: [],
    contains: inferContains(text),
    custom: true
  };
}
