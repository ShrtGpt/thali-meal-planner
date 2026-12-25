/**
 * app.js
 * Central state store, actions and event wiring. Business logic lives in js/engine/*,
 * markup in js/ui/renderers.js. Data arrives through js/data/library.js only.
 *
 * Flow: event -> action (changes `state`) -> render() -> save().
 */

import { loadLibrary } from '../data/library.js';
import { MEAL_TYPES, allowsDiet, matchFridge } from '../engine/filterEngine.js';
import { shuffleDay, swapMeal } from '../engine/scoringEngine.js';
import { closeGap, proteinStatus } from '../engine/proteinEngine.js';
import * as ui from './renderers.js';

const STORAGE_KEY = 'thali.app.v1';
const RECENT_LIMIT = 12;
const HISTORY_LIMIT = 20;
const SAMPLE_FRIDGE = ['paneer', 'spinach', 'tomato'];

/** All app state. Plain data, so it can be saved, restored or synced later. */
export const state = {
  library: { recipes: [], sides: [] },
  prefs: {
    diet: 'eggetarian',
    cookMode: 'standard',
    phase: 'high_protein',
    nutrients: ['iron'],
    fridgeIngredients: [...SAMPLE_FRIDGE]
  },
  target: 80,
  plan: {},
  locked: [],
  recentIds: [],
  sampleFridge: true,
  history: [],
  gapNote: '',
  suggest: { items: [], active: -1, term: '' }
};

const $ = (id) => document.getElementById(id);
let vocabulary = [];
let lastRenderedIds = {};
let recipeOpener = null;

/* ---------- persistence ---------- */

function dehydrate(plan) {
  return Object.fromEntries(MEAL_TYPES.filter((t) => plan[t]).map((t) => [t, {
    recipeId: plan[t].recipe.id,
    sideIds: plan[t].sides.map((s) => s.id),
    swappedForProtein: !!plan[t].swappedForProtein,
    relaxed: plan[t].relaxed || []
  }]));
}

function hydrate(saved) {
  const recipes = new Map(state.library.recipes.map((r) => [r.id, r]));
  const sides = new Map(state.library.sides.map((s) => [s.id, s]));
  const plan = {};
  for (const t of MEAL_TYPES) {
    const m = saved?.[t];
    const recipe = m && recipes.get(m.recipeId);
    if (!recipe || !Array.isArray(m.sideIds) || !m.sideIds.every((id) => sides.has(id))) return null;
    plan[t] = {
      mealType: t, recipe, sides: m.sideIds.map((id) => sides.get(id)),
      swappedForProtein: !!m.swappedForProtein, relaxed: m.relaxed || [], breakdown: null
    };
  }
  return plan;
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      prefs: state.prefs, target: state.target, locked: state.locked,
      recentIds: state.recentIds, sampleFridge: state.sampleFridge, plan: dehydrate(state.plan)
    }));
  } catch { /* storage unavailable: the app still works for this visit */ }
}

function restore() {
  let s;
  try { s = JSON.parse(localStorage.getItem(STORAGE_KEY)); } catch { return; }
  if (!s || typeof s !== 'object') return;
  if (s.prefs) state.prefs = { ...state.prefs, ...s.prefs };
  if (Number.isFinite(s.target)) state.target = s.target;
  if (Array.isArray(s.recentIds)) state.recentIds = s.recentIds;
  if (typeof s.sampleFridge === 'boolean') state.sampleFridge = s.sampleFridge;
  const plan = hydrate(s.plan);
  if (plan) {
    state.plan = plan;
    state.locked = (s.locked || []).filter((t) => MEAL_TYPES.includes(t));
  }
}

/* ---------- actions ---------- */

function record() {
  state.history.push({ plan: state.plan, locked: [...state.locked] });
  if (state.history.length > HISTORY_LIMIT) state.history.shift();
}

function remember(plan) {
  const ids = MEAL_TYPES.map((t) => plan[t]?.recipe.id).filter(Boolean);
  state.recentIds = [...state.recentIds.filter((id) => !ids.includes(id)), ...ids].slice(-RECENT_LIMIT);
}

/** New picks for unlocked meals, then a light protein fit (1 swap, 1 side per meal). */
function shuffle() {
  const { recipes, sides } = state.library;
  const opts = { lockedTypes: state.locked, recentIds: state.recentIds };
  const next = shuffleDay(recipes, state.prefs, state.plan, opts);
  state.plan = closeGap(recipes, sides, state.prefs, next, state.target,
    { ...opts, maxSwaps: 1, maxSidesPerMeal: 1 }).plan;
  remember(state.plan);
}

function gapAdvice(status) {
  const tips = [];
  if (state.prefs.diet !== 'non-veg') tips.push('a wider diet');
  if (state.prefs.cookMode !== 'slow') tips.push('a longer cook time');
  if (state.locked.length) tips.push('unlocking a meal');
  tips.push('a lower goal');
  return `Still ${status.shortfall} g short with these settings. Try ${tips.join(', ')}.`;
}

function setPrefs(patch) {
  record();
  state.prefs = { ...state.prefs, ...patch };
  shuffle();
}

function addFridge(raw) {
  const items = raw.map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!items.length) return;
  record();
  const base = state.sampleFridge ? [] : state.prefs.fridgeIngredients;
  state.sampleFridge = false;
  state.prefs = { ...state.prefs, fridgeIngredients: [...new Set([...base, ...items])] };
  shuffle();
}

const actions = {
  shuffle() { record(); shuffle(); },
  'close-gap'() {
    record();
    const { recipes, sides } = state.library;
    const out = closeGap(recipes, sides, state.prefs, state.plan, state.target,
      { lockedTypes: state.locked, recentIds: state.recentIds });
    state.plan = out.plan;
    state.gapNote = out.status.met ? '' : gapAdvice(out.status);
  },
  undo() {
    const prev = state.history.pop();
    if (prev) { state.plan = prev.plan; state.locked = prev.locked; }
  },
  diet(v) {
    record();
    state.prefs = { ...state.prefs, diet: v };
    state.locked = state.locked.filter((t) => allowsDiet(v, state.plan[t].recipe.diet));
    shuffle();
  },
  cook(v) { setPrefs({ cookMode: v }); },
  phase(v) { setPrefs({ phase: v === 'any' ? null : v }); },
  nutrient(v) {
    const n = state.prefs.nutrients;
    setPrefs({ nutrients: n.includes(v) ? n.filter((x) => x !== v) : [...n, v] });
  },
  lock(_, t) {
    state.locked = state.locked.includes(t) ? state.locked.filter((x) => x !== t) : [...state.locked, t];
  },
  swap(_, t) {
    if (state.locked.includes(t)) return;
    record();
    state.plan = swapMeal(state.library.recipes, state.prefs, state.plan, t, { recentIds: state.recentIds });
    remember(state.plan);
  },
  recipe(_, t, el) { openRecipe(t, el); return false; },
  'remove-side'(id, t) {
    record();
    state.plan = { ...state.plan, [t]: { ...state.plan[t], sides: state.plan[t].sides.filter((s) => s.id !== id) } };
  },
  'remove-fridge'(v) {
    record();
    state.sampleFridge = false;
    state.prefs = { ...state.prefs, fridgeIngredients: state.prefs.fridgeIngredients.filter((x) => x !== v) };
    shuffle();
  },
  'clear-fridge'() {
    record();
    state.sampleFridge = false;
    state.prefs = { ...state.prefs, fridgeIngredients: [] };
    shuffle();
  },
  'pick-suggestion'(v) {
    $('fridge-input').value = '';
    closeSuggestions();
    addFridge([v]);
    $('fridge-input').focus();
  }
};

/* ---------- render ---------- */

function render() {
  const { prefs, plan, locked } = state;
  const status = proteinStatus(plan, state.target);
  const allowed = state.library.recipes.filter((r) => allowsDiet(prefs.diet, r.diet));
  const changed = new Set(MEAL_TYPES.filter((t) => plan[t] && lastRenderedIds[t] !== plan[t].recipe.id));
  lastRenderedIds = Object.fromEntries(MEAL_TYPES.map((t) => [t, plan[t]?.recipe.id]));

  ui.renderDiet($('diet'), prefs.diet);
  ui.renderPhases($('phases'), prefs.phase);
  ui.renderCook($('cook'), prefs.cookMode);
  ui.renderNutrients($('nutrients'), prefs.nutrients);
  ui.renderFridge($('fridge-chips'), $('fridge-hint'), prefs.fridgeIngredients, {
    matches: allowed.filter((r) => matchFridge(r, prefs.fridgeIngredients).length).length,
    sample: state.sampleFridge
  });
  $('target').value = state.target;
  ui.renderProtein(proteinEls(), status, state.gapNote);
  ui.renderMeals($('meals'), plan, { locked, fridge: prefs.fridgeIngredients, changed });
  $('meals-meta').textContent = `${allowed.length} recipes fit your diet · ${status.total} g protein today`;
  $('undo').disabled = !state.history.length;
  save();
}

const proteinEls = () => ({
  ringEl: $('ring'), outEl: $('target-out'), statusEl: $('protein-status'),
  gapBtn: $('close-gap'), noteEl: $('gap-note')
});

/** After a re-render, put focus back on the control the user pressed. */
function refocus(key) {
  if (!key) return;
  const sel = `[data-action="${key.action}"]` +
    (key.value != null ? `[data-value="${CSS.escape(key.value)}"]` : '') +
    (key.meal ? `[data-meal="${key.meal}"]` : '');
  const el = document.querySelector(sel);
  if (el && !el.disabled) el.focus();
  else if (key.meal) $(`meal-${key.meal}`)?.querySelector('button:not([disabled])')?.focus();
}

/* ---------- recipe sheet ---------- */

function openRecipe(t, opener) {
  const meal = state.plan[t];
  if (!meal) return;
  const dialog = $('recipe');
  ui.renderRecipe(dialog, meal, state.prefs.fridgeIngredients);
  recipeOpener = opener;
  dialog.showModal();
}

/* ---------- fridge autocomplete ---------- */

function buildVocabulary() {
  const count = new Map();
  for (const x of [...state.library.recipes, ...state.library.sides]) {
    for (const g of x.ingredients) count.set(g, (count.get(g) || 0) + 1);
  }
  vocabulary = [...count.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([g]) => g);
}

function updateSuggestions() {
  const input = $('fridge-input');
  const term = input.value.split(',').pop().trim().toLowerCase();
  const have = new Set(state.sampleFridge ? [] : state.prefs.fridgeIngredients);
  let items = [];
  if (term) {
    const pool = vocabulary.filter((g) => !have.has(g));
    items = [
      ...pool.filter((g) => g.startsWith(term) || g.includes(` ${term}`)),
      ...pool.filter((g) => !g.startsWith(term) && !g.includes(` ${term}`) && g.includes(term))
    ].slice(0, 6);
  }
  state.suggest = { items, active: -1, term };
  ui.renderSuggestions($('fridge-suggest'), input, items, -1, term);
}

function closeSuggestions() {
  state.suggest = { items: [], active: -1, term: '' };
  ui.renderSuggestions($('fridge-suggest'), $('fridge-input'), [], -1, '');
}

function onFridgeKey(e) {
  const s = state.suggest;
  if (!s.items.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    // Cycle through -1 (the typed text) and 0..n-1 (the suggestions).
    const next = s.active + (e.key === 'ArrowDown' ? 1 : -1);
    s.active = next >= s.items.length ? -1 : next < -1 ? s.items.length - 1 : next;
    ui.renderSuggestions($('fridge-suggest'), e.target, s.items, s.active, s.term);
  } else if (e.key === 'Enter' && s.active >= 0) {
    e.preventDefault();
    actions['pick-suggestion'](s.items[s.active]);
    render();
  } else if (e.key === 'Escape') {
    closeSuggestions();
  }
}

/* ---------- wiring ---------- */

function onClick(e) {
  const el = e.target.closest('[data-action]');
  if (!el || el.disabled || !state.library.recipes.length) return;
  const { action, value, meal } = el.dataset;
  const fn = actions[action];
  if (!fn) return;
  if (action !== 'close-gap') state.gapNote = '';
  const keep = fn(value, meal, el);
  if (keep === false) return;
  render();
  refocus({ action, value, meal });
}

function wire() {
  document.addEventListener('click', onClick);

  const target = $('target');
  target.addEventListener('input', () => {
    state.target = Number(target.value);
    state.gapNote = '';
    ui.renderProtein(proteinEls(), proteinStatus(state.plan, state.target), '');
  });
  target.addEventListener('change', save);

  const input = $('fridge-input');
  input.addEventListener('input', updateSuggestions);
  input.addEventListener('keydown', onFridgeKey);
  input.addEventListener('blur', () => setTimeout(closeSuggestions, 0));
  // Keep focus in the input while tapping a suggestion.
  $('fridge-suggest').addEventListener('pointerdown', (e) => e.preventDefault());
  $('fridge-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const raw = input.value.split(',');
    input.value = '';
    closeSuggestions();
    addFridge(raw);
    render();
    input.focus();
  });

  const dialog = $('recipe');
  dialog.addEventListener('click', (e) => { if (e.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => { recipeOpener?.focus(); recipeOpener = null; });
}

async function boot() {
  wire();
  try {
    state.library = await loadLibrary();
  } catch (err) {
    ui.renderError($('meals'), `Couldn't load recipes (${err.message}). Open the app through a web server, not as a file.`);
    return;
  }
  buildVocabulary();
  restore();
  if (!MEAL_TYPES.every((t) => state.plan[t])) shuffle();
  render();
}

boot();
