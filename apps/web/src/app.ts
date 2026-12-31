/**
 * app.ts
 * Central state store, actions and event wiring. Business logic lives in @thali/engine,
 * markup in ui/renderers.ts. Data arrives through data/library.ts only.
 *
 * Flow: event -> action (changes `state`) -> render() -> save().
 */

import {
  MEAL_TYPES, isMainMeal, allowsDiet, avoidsOk, matchFridge, INGREDIENT_ALIASES,
  shuffleDay, swapMeal, rankAlternatives, placeRecipe, closeGap, proteinStatus
} from '@thali/engine';
import { loadLibrary } from './data/library.ts';
import * as ui from './ui/renderers.ts';
import { byId as $, reducedMotion } from './ui/dom.ts';
import { mountAccountMenu } from './ui/accountMenu.ts';
import type { Library } from './data/library.ts';
import type { CookMode, Diet, Plan, Prefs, Side, SlotId, ProteinStatus } from '@thali/engine';

/** A meal the user added to the day. The three main meals are always there. */
interface ExtraSlot { id: SlotId; name: string; time: string }

interface Snapshot { plan: Plan; locked: SlotId[]; slots: ExtraSlot[] }

interface SavedMeal { recipeId: string; sideIds: string[]; swappedForProtein: boolean; relaxed: string[] }

interface AppState {
  library: Library;
  prefs: Prefs;
  target: number;
  plan: Plan;
  slots: ExtraSlot[];
  locked: SlotId[];
  recentIds: string[];
  sampleFridge: boolean;
  history: Snapshot[];
  gapNote: string;
  suggest: { items: string[]; active: number; term: string; aliasOf?: Record<string, string> };
}

/** An action returns false when it handled its own rendering (e.g. opened a sheet). */
type Action = (value: string, meal: SlotId, el: HTMLElement) => void | false;

const STORAGE_KEY = 'thali.app.v1';
const RECENT_LIMIT = 12;
const HISTORY_LIMIT = 20;
const SAMPLE_FRIDGE = ['paneer', 'spinach', 'tomato'];
/** When the three main meals sit in the day, so added meals can be placed between them. */
const MAIN_TIMES: Record<string, string> = { breakfast: '08:00', lunch: '13:00', dinner: '20:00' };
const MAX_EXTRA = 4;
const SLOT_IDEAS: readonly (readonly [name: string, time: string])[] = [['Morning snack', '11:00'], ['Evening snack', '17:30'], ['Post-workout', '18:30'], ['Late night', '22:30']];

/** All app state. Plain data, so it can be saved, restored or synced later. */
export const state: AppState = {
  library: { recipes: [], sides: [], vocabulary: [], source: 'bundled' },
  prefs: {
    diet: 'eggetarian',
    avoid: [],
    cookMode: 'standard',
    phase: 'high_protein',
    nutrients: ['iron'],
    fridgeIngredients: [...SAMPLE_FRIDGE]
  },
  target: 80,
  plan: {},
  slots: [],
  locked: [],
  recentIds: [],
  sampleFridge: true,
  history: [],
  gapNote: '',
  suggest: { items: [], active: -1, term: '' }
};

let vocabulary: string[] = [];
let lastRenderedIds: Record<SlotId, string | undefined> = {};
let lastSideKeys = new Set<string>();
let lastAltKey = '';

/* ---------- meal slots ---------- */

/** Every meal of the day in time order: { id, label, time, extra }. Main meals win a tie. */
function slotList(): ui.Slot[] {
  const main = MEAL_TYPES.map((id) => ({ id, label: ui.MEAL_LABELS[id] ?? id, time: MAIN_TIMES[id] ?? '12:00', extra: false }));
  const extra = state.slots.map((s) => ({ id: s.id, label: s.name, time: s.time, extra: true }));
  return [...main, ...extra].sort((a, b) => a.time.localeCompare(b.time) || Number(a.extra) - Number(b.extra));
}
const slotIds = (): SlotId[] => slotList().map((s) => s.id);
/** The slot for an id; unknown ids get a plain label so a stale button can't crash a render. */
const slotOf = (id: SlotId): ui.Slot => slotList().find((s) => s.id === id) ?? { id, label: id, time: '12:00', extra: true };
const validSlot = (s: unknown): s is ExtraSlot => {
  const x = s as ExtraSlot | null;
  return !!x && typeof x.id === 'string' && /^slot_/.test(x.id) &&
    typeof x.name === 'string' && !!x.name.trim() && typeof x.time === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(x.time);
};

/* ---------- persistence ---------- */

function dehydrate(plan: Plan): Record<SlotId, SavedMeal> {
  return Object.fromEntries(Object.entries(plan).map(([t, m]) => [t, {
    recipeId: m.recipe.id,
    sideIds: m.sides.map((s) => s.id),
    swappedForProtein: !!m.swappedForProtein,
    relaxed: m.relaxed || []
  }]));
}

function hydrate(saved: Record<SlotId, SavedMeal> | undefined): Plan | null {
  const recipes = new Map(state.library.recipes.map((r) => [r.id, r]));
  const sides = new Map(state.library.sides.map((s) => [s.id, s]));
  const plan: Plan = {};
  for (const t of slotIds()) {
    const m = saved?.[t];
    const recipe = m && recipes.get(m.recipeId);
    const ok = recipe && Array.isArray(m.sideIds) && m.sideIds.every((id) => sides.has(id));
    if (!ok && isMainMeal(t)) return null;
    if (!ok) continue; // an added meal with no saved dish is filled on boot
    plan[t] = {
      mealType: t, recipe, sides: m.sideIds.map((id) => sides.get(id) as Side),
      swappedForProtein: !!m.swappedForProtein, relaxed: (m.relaxed || []) as Plan[string]['relaxed'],
      score: 0, breakdown: null, fridgeHits: [], nutrientHits: []
    };
  }
  return plan;
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      prefs: state.prefs, target: state.target, locked: state.locked, slots: state.slots,
      recentIds: state.recentIds, sampleFridge: state.sampleFridge, plan: dehydrate(state.plan)
    }));
  } catch { /* storage unavailable: the app still works for this visit */ }
}

function restore(): void {
  let s;
  try { s = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null'); } catch { return; }
  if (!s || typeof s !== 'object') return;
  if (s.prefs) state.prefs = { ...state.prefs, ...s.prefs };
  if (!Array.isArray(state.prefs.avoid)) state.prefs.avoid = [];
  if (Number.isFinite(s.target)) state.target = s.target;
  if (Array.isArray(s.recentIds)) state.recentIds = s.recentIds;
  if (typeof s.sampleFridge === 'boolean') state.sampleFridge = s.sampleFridge;
  if (Array.isArray(s.slots)) state.slots = s.slots.filter(validSlot).slice(0, MAX_EXTRA);
  const plan = hydrate(s.plan);
  if (plan) {
    state.plan = plan;
    state.locked = (Array.isArray(s.locked) ? s.locked : []).filter((t: unknown): t is SlotId => typeof t === 'string' && !!plan[t]);
  }
}

/* ---------- actions ---------- */

function record() {
  state.history.push({ plan: state.plan, locked: [...state.locked], slots: state.slots });
  if (state.history.length > HISTORY_LIMIT) state.history.shift();
}

function remember(plan: Plan): void {
  const ids = Object.values(plan).map((m) => m.recipe.id);
  state.recentIds = [...state.recentIds.filter((id) => !ids.includes(id)), ...ids].slice(-RECENT_LIMIT);
}

/** New picks for unlocked meals, then a light protein fit (1 swap, 1 side per meal). */
function shuffle() {
  const { recipes, sides } = state.library;
  const opts = { lockedTypes: state.locked, recentIds: state.recentIds };
  const next = shuffleDay(recipes, state.prefs, state.plan, { ...opts, slots: slotIds() });
  state.plan = closeGap(recipes, sides, state.prefs, next, state.target,
    { ...opts, maxSwaps: 1, maxSidesPerMeal: 1 }).plan;
  remember(state.plan);
}

function gapAdvice(status: ProteinStatus): string {
  const tips = [];
  if (state.prefs.avoid.length) tips.push('fewer avoided items');
  if (state.prefs.diet !== 'non-veg') tips.push('a wider diet');
  if (state.prefs.cookMode !== 'slow') tips.push('a longer cook time');
  if (state.locked.length) tips.push('unlocking a meal');
  tips.push('a lower goal');
  return `Still ${status.shortfall} g short with these settings. Try ${tips.join(', ')}.`;
}

function setPrefs(patch: Partial<Prefs>): void {
  record();
  state.prefs = { ...state.prefs, ...patch };
  shuffle();
}

function addFridge(raw: string[]): void {
  const items = raw.map((s) => s.trim().toLowerCase()).filter(Boolean);
  if (!items.length) return;
  record();
  const base = state.sampleFridge ? [] : state.prefs.fridgeIngredients;
  state.sampleFridge = false;
  state.prefs = { ...state.prefs, fridgeIngredients: [...new Set([...base, ...items])] };
  shuffle();
}

const actions: Record<string, Action> = {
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
    if (prev) { state.plan = prev.plan; state.locked = prev.locked; state.slots = prev.slots; }
  },
  diet(v) {
    record();
    state.prefs = { ...state.prefs, diet: v as Diet };
    state.locked = state.locked.filter((t) => allowsDiet(v, state.plan[t].recipe.diet));
    shuffle();
  },
  avoid(v) {
    record();
    const a = state.prefs.avoid;
    const avoid = a.includes(v) ? a.filter((x) => x !== v) : [...a, v];
    state.prefs = { ...state.prefs, avoid };
    // Avoid is a hard rule: a locked meal or side that breaks it must go.
    state.locked = state.locked.filter((t) => avoidsOk(state.plan[t].recipe, avoid));
    state.plan = Object.fromEntries(Object.entries(state.plan).map(([t, m]) => [t,
      m && { ...m, sides: m.sides.filter((s) => avoidsOk(s, avoid)) }]));
    shuffle();
  },
  cook(v) { setPrefs({ cookMode: v as CookMode }); },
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
  'use-alt'(id, t) {
    if (state.locked.includes(t)) return false;
    record();
    state.plan = placeRecipe(state.library.recipes, state.prefs, state.plan, t, id, { recentIds: state.recentIds });
    remember(state.plan);
  },
  'open-prefs'(_, __, el) { openSheet($<HTMLDialogElement>('prefs'), el); return false; },
  'open-add-slot'(_, __, el) { openAddSlot(el); return false; },
  'remove-slot'(_, t) {
    if (!state.slots.some((s) => s.id === t)) return false;
    record();
    state.slots = state.slots.filter((s) => s.id !== t);
    const { [t]: _gone, ...rest } = state.plan;
    state.plan = rest;
    state.locked = state.locked.filter((x) => x !== t);
  },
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
  'pick-suggestion'(v) { pickSuggestion(v); }
};

function pickSuggestion(v: string): void {
  const input = $<HTMLInputElement>('fridge-input');
  // Keep anything typed before the last comma: "paneer, toma" + tomato adds both.
  const earlier = input.value.split(',').slice(0, -1);
  input.value = '';
  closeSuggestions();
  addFridge([...earlier, v]);
  input.focus();
}

/* ---------- render ---------- */

function render() {
  const { prefs, plan, locked } = state;
  const status = proteinStatus(plan, state.target);
  const allowed = state.library.recipes.filter((r) =>
    allowsDiet(prefs.diet, r.diet) && avoidsOk(r, prefs.avoid));
  const slots = slotList();
  const ids = slots.map((s) => s.id);
  const changed = new Set(ids.filter((t) => plan[t] && lastRenderedIds[t] !== plan[t].recipe.id));
  lastRenderedIds = Object.fromEntries(ids.map((t) => [t, plan[t]?.recipe.id]));
  const sideKeys = new Set(ids.flatMap((t) => (plan[t]?.sides || []).map((s) => `${t}:${s.id}`)));
  const newSides = new Set([...sideKeys].filter((k) => !lastSideKeys.has(k) && !changed.has(k.split(':')[0])));
  lastSideKeys = sideKeys;

  ui.renderDiet($('diet'), prefs.diet);
  ui.renderAvoid($('allergies'), $('dont-eat'), prefs.avoid);
  ui.renderPrefsSummary($('prefs-summary'), $('prefs-count'), prefs);
  ui.renderPhases($('phases'), prefs.phase);
  ui.renderCook($('cook'), prefs.cookMode);
  ui.renderNutrients($('nutrients'), prefs.nutrients);
  ui.renderFridge($('fridge-chips'), $('fridge-hint'), prefs.fridgeIngredients, {
    matches: allowed.filter((r) => matchFridge(r, prefs.fridgeIngredients).length).length,
    sample: state.sampleFridge
  });
  $<HTMLInputElement>('target').value = String(state.target);
  ui.renderProtein(proteinEls(), status, state.gapNote);
  ui.renderMeals($('meals'), plan, { slots, locked, fridge: prefs.fridgeIngredients, changed, newSides });
  $<HTMLButtonElement>('open-add-slot').disabled = state.slots.length >= MAX_EXTRA;
  $<HTMLButtonElement>('open-add-slot').title = state.slots.length >= MAX_EXTRA ? `Up to ${MAX_EXTRA} added meals` : '';
  const rows = exploreRows(plan, prefs, slots);
  const altKey = rows.map((r) => r.alts.map((a) => a.recipe.id).join()).join('|');
  ui.renderExplore($('explore'), rows, { locked, fridge: prefs.fridgeIngredients, fresh: altKey !== lastAltKey });
  lastAltKey = altKey;
  $('meals-meta').textContent = `${allowed.length} recipes fit your diet · ${status.total} g protein today`;
  $('prefs-match').textContent = `${allowed.length} recipes match`;
  $<HTMLButtonElement>('undo').disabled = !state.history.length;
  save();
}

const proteinEls = () => ({
  ringEl: $('ring'), outEl: $('target-out'), statusEl: $('protein-status'),
  gapBtn: $<HTMLButtonElement>('close-gap'), noteEl: $('gap-note'), inputEl: $<HTMLInputElement>('target')
});

/** After a re-render, put focus back on the control the user pressed. */
function refocus(key: { action: string; value?: string; meal?: SlotId }): void {
  if (!key) return;
  const sel = `[data-action="${key.action}"]` +
    (key.value != null ? `[data-value="${CSS.escape(key.value)}"]` : '') +
    (key.meal ? `[data-meal="${key.meal}"]` : '');
  const el = document.querySelector<HTMLButtonElement>(sel);
  if (el && !el.disabled) el.focus();
  else if (key.meal) document.getElementById(`meal-${key.meal}`)?.querySelector<HTMLElement>('button:not([disabled])')?.focus();
}

/* ---------- sheets (recipe and preferences) ---------- */

/** The control that opened each sheet, so focus can go back to it on close. */
const openers = new WeakMap<HTMLDialogElement, HTMLElement | null>();

function openSheet(dialog: HTMLDialogElement, opener: HTMLElement | null): void {
  openers.set(dialog, opener);
  dialog.classList.remove('closing');
  dialog.showModal();
}

/** Plays the slide-out animation, then closes. Focus returns to the opener on 'close'. */
function closeSheet(dialog: HTMLDialogElement): void {
  if (!dialog.open || dialog.classList.contains('closing')) return;
  if (reducedMotion()) { dialog.close(); return; }
  dialog.classList.add('closing');
  const done = () => { clearTimeout(timer); dialog.classList.remove('closing'); dialog.close(); };
  const timer = setTimeout(done, 400);
  dialog.addEventListener('animationend', function onEnd(e: AnimationEvent) {
    if (e.target !== dialog) return;
    dialog.removeEventListener('animationend', onEnd);
    done();
  });
}

function wireSheet(dialog: HTMLDialogElement): void {
  dialog.addEventListener('click', (e) => {
    if (e.target === dialog || (e.target as HTMLElement).closest('[data-close]')) closeSheet(dialog);
  });
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); closeSheet(dialog); });
  dialog.addEventListener('close', () => { openers.get(dialog)?.focus(); openers.delete(dialog); });
}

/**
 * The "More dishes" rows. A dish shown in an earlier row is skipped in later rows,
 * so the three rows differ, unless that would leave a row with fewer than 4.
 */
function exploreRows(plan: Plan, prefs: Prefs, slots: readonly ui.Slot[]): ui.ExploreRow[] {
  const shown: string[] = [];
  return slots.map((slot) => {
    const t = slot.id;
    const opts = { recentIds: state.recentIds };
    let alts = rankAlternatives(state.library.recipes, prefs, plan, t, { ...opts, excludeIds: shown });
    if (alts.length < 4) alts = rankAlternatives(state.library.recipes, prefs, plan, t, opts);
    shown.push(...alts.map((a) => a.recipe.id));
    return { slot, current: plan[t]?.recipe.name, alts };
  });
}

/** Opens the recipe of a dish from the "More dishes" rows, with a Swap button. */
function openPreview(id: string, t: SlotId, opener: HTMLElement | null): void {
  const entry = rankAlternatives(state.library.recipes, state.prefs, state.plan, t, { recentIds: state.recentIds, limit: 50 })
    .find((a) => a.recipe.id === id);
  if (!entry) return;
  const dialog = $<HTMLDialogElement>('recipe');
  ui.renderRecipe(dialog, { mealType: t, ...entry, relaxed: [], sides: [] }, state.prefs.fridgeIngredients, slotOf(t), {
    swapInto: { locked: state.locked.includes(t), current: state.plan[t]?.recipe.name || '' }
  });
  openSheet(dialog, opener);
}

function openRecipe(t: SlotId, opener: HTMLElement | null): void {
  const meal = state.plan[t];
  if (!meal) return;
  const dialog = $<HTMLDialogElement>('recipe');
  ui.renderRecipe(dialog, meal, state.prefs.fridgeIngredients, slotOf(t));
  openSheet(dialog, opener);
}

/* ---------- add a meal ---------- */

function openAddSlot(opener: HTMLElement | null): void {
  const taken = new Set(state.slots.map((s) => s.name.toLowerCase()));
  const ideas = SLOT_IDEAS.filter(([n]) => !taken.has(n.toLowerCase()));
  $<HTMLInputElement>('slot-name').value = '';
  $<HTMLInputElement>('slot-time').value = (ideas.find(([n]) => n === 'Evening snack') || ideas[0] || SLOT_IDEAS[1])[1];
  $('slot-error').textContent = '';
  $('slot-ideas').innerHTML = ideas.map(([n, time]) =>
    `<button type="button" class="pill" data-idea="${ui.esc(n)}" data-time="${time}">${ui.esc(n)} <span class="muted">${ui.formatTime(time)}</span></button>`
  ).join('');
  openSheet($<HTMLDialogElement>('add-slot'), opener);
  $<HTMLInputElement>('slot-name').focus();
}

function addSlot(e: SubmitEvent): void {
  e.preventDefault();
  const name = $<HTMLInputElement>('slot-name').value.trim().replace(/\s+/g, ' ');
  const time = $<HTMLInputElement>('slot-time').value;
  const fail = (id: string, msg: string) => { $('slot-error').textContent = msg; $(id).focus(); };
  if (!name) return fail('slot-name', 'Give this meal a name.');
  if (!time) return fail('slot-time', 'Pick a time.');
  const clash = slotList().find((s) => s.label.toLowerCase() === name.toLowerCase());
  if (clash) return fail('slot-name', `You already have ${clash.label} today.`);
  if (state.slots.length >= MAX_EXTRA) return fail('slot-name', `You can add up to ${MAX_EXTRA} meals.`);

  record();
  const id = `slot_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
  state.slots = [...state.slots, { id, name, time }];
  state.plan = swapMeal(state.library.recipes, state.prefs, state.plan, id, { recentIds: state.recentIds });
  remember(state.plan);
  state.gapNote = '';
  closeSheet($<HTMLDialogElement>('add-slot'));
  render();
  const card = $(`meal-${id}`);
  openers.set($<HTMLDialogElement>('add-slot'), card.querySelector<HTMLElement>('[data-action="recipe"]') || $<HTMLButtonElement>('open-add-slot'));
  card.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' });
}

/* ---------- fridge autocomplete ---------- */

function updateSuggestions() {
  const input = $<HTMLInputElement>('fridge-input');
  const term = (input.value.split(',').pop() ?? '').trim().toLowerCase();
  const have = new Set(state.sampleFridge ? [] : state.prefs.fridgeIngredients);
  let items: string[] = [];
  const aliasOf: Record<string, string> = {};
  if (term) {
    const pool = vocabulary.filter((g) => !have.has(g));
    const starts = (w: string) => w.startsWith(term) || w.includes(` ${term}`);
    // Hindi and other names ("matar", "green peas") point at the tag the recipes use ("peas").
    for (const [alias, tag] of Object.entries(INGREDIENT_ALIASES)) {
      if (starts(alias) && !starts(tag) && pool.includes(tag) && !aliasOf[tag]) aliasOf[tag] = alias;
    }
    items = [...new Set([
      ...pool.filter(starts),
      ...Object.keys(aliasOf),
      ...pool.filter((g) => !starts(g) && g.includes(term))
    ])].slice(0, 6);
  }
  state.suggest = { items, active: -1, term, aliasOf };
  ui.renderSuggestions($('fridge-suggest'), input, items, -1, term, aliasOf);
}

function closeSuggestions() {
  state.suggest = { items: [], active: -1, term: '' };
  ui.renderSuggestions($('fridge-suggest'), $<HTMLInputElement>('fridge-input'), [], -1, '');
}

function onFridgeKey(e: KeyboardEvent): void {
  const s = state.suggest;
  if (!s.items.length) return;
  if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    // Cycle through -1 (the typed text) and 0..n-1 (the suggestions).
    const next = s.active + (e.key === 'ArrowDown' ? 1 : -1);
    s.active = next >= s.items.length ? -1 : next < -1 ? s.items.length - 1 : next;
    ui.renderSuggestions($('fridge-suggest'), e.target as HTMLInputElement, s.items, s.active, s.term, s.aliasOf);
  } else if (e.key === 'Enter') {
    const choice = chosenSuggestion();
    if (!choice) return; // an exact ingredient was typed: the form adds it as is
    e.preventDefault();
    pickSuggestion(choice);
    render();
  } else if (e.key === 'Escape') {
    e.preventDefault(); // close the list only, not the Preferences panel
    closeSuggestions();
  }
}

/**
 * The suggestion Enter or Add should use: the highlighted one, else the top one.
 * Null when nothing is listed or the typed text is already a known ingredient.
 */
function chosenSuggestion(): string | null {
  const s = state.suggest;
  if (!s.items.length) return null;
  if (s.active >= 0) return s.items[s.active] ?? null;
  return vocabulary.includes(s.term) ? null : s.items[0] ?? null;
}

/* ---------- wiring ---------- */

function onClick(e: MouseEvent): void {
  const target = e.target as HTMLElement;
  const el = target.closest<HTMLButtonElement>('[data-action]');
  if (!el) {
    // A tap anywhere else on a meal card opens its recipe.
    if (target.closest('button, a, input')) return;
    const card = target.closest<HTMLElement>('.meal[data-meal]');
    if (card?.dataset.meal) openRecipe(card.dataset.meal, card.querySelector<HTMLElement>('[data-action="recipe"]'));
    const alt = target.closest<HTMLElement>('.alt[data-alt]');
    if (alt?.dataset.alt && alt.dataset.meal) openPreview(alt.dataset.alt, alt.dataset.meal, alt.querySelector<HTMLElement>('[data-action="use-alt"]'));
    return;
  }
  if (el.disabled || !state.library.recipes.length) return;
  const { action = '', value = '', meal = '' } = el.dataset;
  const fn = actions[action];
  if (!fn) return;
  if (action !== 'close-gap') state.gapNote = '';
  const keep = fn(value, meal, el);
  if (keep === false) return;
  render();
  if (action === 'use-alt') {
    // Show the dish landing in its slot.
    const card = $(`meal-${meal}`);
    card.querySelector<HTMLElement>('[data-action="recipe"]')?.focus({ preventScroll: true });
    card.scrollIntoView({ behavior: reducedMotion() ? 'auto' : 'smooth', block: 'center' });
    ui.pulse(card, 'flash');
    return;
  }
  if (action === 'remove-slot') { $<HTMLButtonElement>('open-add-slot').focus(); return; }
  refocus({ action, value: el.dataset.value, meal: el.dataset.meal });
  if (action === 'shuffle') {
    ui.pulse($<HTMLButtonElement>('shuffle'), 'rolling');
    for (const t of state.locked) ui.pulse($(`meal-${t}`), 'nudge');
  }
}

function wire() {
  document.addEventListener('click', onClick);

  const target = $<HTMLInputElement>('target');
  target.addEventListener('input', () => {
    state.target = Number(target.value);
    state.gapNote = '';
    ui.renderProtein(proteinEls(), proteinStatus(state.plan, state.target), '');
  });
  target.addEventListener('change', save);

  const input = $<HTMLInputElement>('fridge-input');
  input.addEventListener('input', updateSuggestions);
  input.addEventListener('keydown', onFridgeKey);
  input.addEventListener('blur', () => setTimeout(closeSuggestions, 0));
  // Keep focus in the input while tapping a suggestion.
  $('fridge-suggest').addEventListener('pointerdown', (e) => e.preventDefault());
  $<HTMLFormElement>('fridge-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const choice = chosenSuggestion();
    if (choice) { pickSuggestion(choice); render(); return; }
    const raw = input.value.split(',');
    input.value = '';
    closeSuggestions();
    addFridge(raw);
    render();
    input.focus();
  });

  // Arrow buttons on the "More dishes" rows.
  $('explore').addEventListener('click', (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>('[data-scroll]');
    if (!btn) return;
    const rail = document.querySelector(`.rail[data-row="${btn.dataset.row}"]`);
    rail?.scrollBy({ left: Number(btn.dataset.scroll) * rail.clientWidth * 0.85, behavior: reducedMotion() ? 'auto' : 'smooth' });
  });

  wireSheet($<HTMLDialogElement>('recipe'));
  wireSheet($<HTMLDialogElement>('prefs'));
  wireSheet($<HTMLDialogElement>('add-slot'));
  $<HTMLFormElement>('add-slot-form').addEventListener('submit', addSlot);
  $('slot-ideas').addEventListener('click', (e) => {
    const b = (e.target as HTMLElement).closest<HTMLElement>('[data-idea]');
    if (!b) return;
    $<HTMLInputElement>('slot-name').value = b.dataset.idea ?? '';
    $<HTMLInputElement>('slot-time').value = b.dataset.time ?? '';
    $('slot-error').textContent = '';
    $<HTMLInputElement>('slot-name').focus();
  });

  const bar = $('appbar');
  addEventListener('scroll', () => bar.classList.toggle('scrolled', scrollY > 4), { passive: true });
  $('today').textContent = new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' });
}

async function boot() {
  wire();
  void mountAccountMenu($('account')); // independent of the plan; never blocks it
  try {
    state.library = await loadLibrary();
  } catch (err) {
    ui.renderError($('meals'), `Couldn't load recipes (${err instanceof Error ? err.message : String(err)}). Open the app through a web server, not as a file.`);
    return;
  }
  vocabulary = state.library.vocabulary;
  restore();
  if (!MEAL_TYPES.every((t) => state.plan[t])) shuffle();
  // An added meal whose saved dish is gone (e.g. a deleted own dish) gets a new one.
  for (const t of slotIds()) {
    if (!state.plan[t]) state.plan = swapMeal(state.library.recipes, state.prefs, state.plan, t, { recentIds: state.recentIds });
  }
  render();
}

boot();
