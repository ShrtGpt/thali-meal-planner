/**
 * renderers.ts
 * DOM rendering only. Each function takes plain state and writes markup into an
 * element; none of them changes app state. Buttons carry data-action / data-value /
 * data-meal attributes, and app.js handles their clicks through one delegated listener.
 * Every value that comes from data is escaped before it joins HTML.
 */

import { matchFridge, ALLERGENS, DONT_EAT } from '@thali/engine';
import { dishArt } from './dishArt.ts';
import type { CookMode, Diet, Meal, Plan, Prefs, Scored, SlotId } from '@thali/engine';
import type { ProteinStatus } from '@thali/engine';

/** A meal of the day as the renderers see it. Main meals use their own icon; added ones the snack cup. */
export interface Slot {
  id: SlotId;
  label: string;
  /** "HH:MM" */
  time: string;
  extra: boolean;
}

export interface ExploreRow {
  slot: Slot;
  current: string | undefined;
  alts: Scored[];
}

type Option = readonly [value: string, label: string, sub?: string];

/** querySelector for elements the markup is known to contain. */
const q = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T => root.querySelector(sel) as T;

export const DIET_OPTIONS: readonly (readonly [Diet, string])[] = [
  ['vegan', 'Vegan'],
  ['veg', 'Veg'],
  ['eggetarian', 'Veg + egg'],
  ['non-veg', 'Non-veg']
];
export const COOK_OPTIONS: readonly (readonly [CookMode, string, string])[] = [
  ['quick', 'Quick', 'up to 20 min'],
  ['standard', 'Standard', 'up to 45 min'],
  ['slow', 'Slow', 'any time']
];
export const PHASE_OPTIONS: readonly (readonly [string, string, string])[] = [
  ['any', 'Any day', 'No preference'],
  ['high_protein', 'High protein', 'Paneer, eggs, dals, meat'],
  ['comfort', 'Comfort', 'Warm and homely'],
  ['light', 'Light', 'Easy on the stomach'],
  ['fresh', 'Fresh', 'Crunchy and bright']
];
export const NUTRIENT_OPTIONS: readonly (readonly [string, string])[] = [
  ['iron', 'Iron'], ['fiber', 'Fiber'], ['calcium', 'Calcium'], ['magnesium', 'Magnesium'],
  ['zinc', 'Zinc'], ['b12', 'B12'], ['omega3', 'Omega-3'], ['vitamin_c', 'Vitamin C']
];
export const MEAL_LABELS: Record<string, string> = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner', snack: 'Snack' };

/** "17:30" as the user's clock shows it, e.g. "5:30 pm". */
export const formatTime = (hhmm: string): string => {
  const [h = 0, m = 0] = String(hhmm).split(':').map(Number);
  return new Date(2000, 0, 1, h, m).toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
};

const slotIcon = (slot: Slot) => icon(slot.extra ? 'snack' : slot.id);
const ZONE_LABELS: Record<string, string> = { grain: 'Grain', pulse: 'Pulse', sabzi: 'Sabzi', protein_main: 'Protein-rich' };
const DIET_LABELS: Record<string, string> = { vegan: 'Vegan', veg: 'Veg', eggetarian: 'Egg', 'non-veg': 'Non-veg' };
const RELAX_LABELS: Record<string, string> = { fridge: 'fridge', cookMode: 'cook time', mealType: 'meal type' };

const ENTITIES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
export const esc = (v: unknown): string => String(v).replace(/[&<>"']/g, (c) => ENTITIES[c] ?? c);

const pressed = (on: boolean) => `aria-pressed="${on ? 'true' : 'false'}"`;
const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/* ---------- icons (24px line icons, currentColor) ---------- */

const ICONS: Record<string, string> = {
  lock: '<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  snack: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5z"/><path d="M16 10.5h1.5a2.5 2.5 0 0 1 0 5H16M8.5 3.5c-.6.8-.6 1.7 0 2.5M12 3.5c-.6.8-.6 1.7 0 2.5"/>',
  trash: '<path d="M4.5 7h15M9.5 7V4.5h5V7M6.5 7l1 13h9l1-13"/>',
  unlock: '<rect x="5" y="11" width="14" height="10" rx="2.5"/><path d="M8 11V8a4 4 0 0 1 7.6-1.8"/>',
  swap: '<path d="M4 8h14l-3.5-3.5M20 16H6l3.5 3.5"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  check: '<path d="M5 12.5l4.5 4.5L19 7.5"/>',
  leaf: '<path d="M5 19c0-8 5-14 14-14 0 9-6 14-14 14z"/><path d="M5 19l7-7"/>',
  arrow: '<path d="M5 12h14M13 6l6 6-6 6"/>',
  info: '<circle cx="12" cy="12" r="9"/><path d="M12 11v5M12 8h.01"/>',
  sliders: '<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>',
  breakfast: '<path d="M3 18h18M6.5 18a5.5 5.5 0 0 1 11 0"/><path d="M12 5v3M5.6 10.6l1.4 1.4M18.4 10.6 17 12"/>',
  lunch: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
  dinner: '<path d="M19.5 14.5A8 8 0 1 1 9.5 4.5a6.5 6.5 0 0 0 10 10z"/>',
  any: '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/>',
  high_protein: '<path d="M7 6.5v11M17 6.5v11M3.5 9.5v5M20.5 9.5v5M7 12h10"/>',
  comfort: '<path d="M3 12.5h18a9 7.5 0 0 1-18 0z"/><path d="M9.5 3.5c-1.2 1.4 1.2 2.4 0 4.5M14.5 3.5c-1.2 1.4 1.2 2.4 0 4.5"/>',
  light: '<path d="M5 19c0-8 5-14 14-14 0 9-6 14-14 14z"/><path d="M5 19l7-7"/>',
  fresh: '<path d="M12 3c4.5 6 7 9.5 7 12.5a7 7 0 0 1-14 0C5 12.5 7.5 9 12 3z"/>'
};

export const icon = (name: string, cls = 'i'): string =>
  `<svg class="${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONS[name] ?? ''}</svg>`;

/** Indian-style food mark: green dot for veg and vegan, amber for egg, brown triangle for non-veg. */
function dietMark(diet: string): string {
  if (diet === 'non-veg') {
    return '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1" y="1" width="14" height="14" rx="2.5" fill="none" stroke="#9a3412" stroke-width="1.6"/><path d="M8 4.2l4 6.8H4z" fill="#9a3412"/></svg>';
  }
  const c = diet === 'eggetarian' ? '#ca8a04' : '#16a34a';
  return `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1" y="1" width="14" height="14" rx="2.5" fill="none" stroke="${c}" stroke-width="1.6"/><circle cx="8" cy="8" r="3.4" fill="${c}"/></svg>`;
}

/** Restarts a one-shot CSS animation class on an element. */
export function pulse(el: HTMLElement | null, cls: string): void {
  if (!el || reducedMotion()) return;
  el.classList.remove(cls);
  void el.offsetWidth;
  el.classList.add(cls);
  setTimeout(() => el.classList.remove(cls), 1200);
}

/**
 * Builds a group of toggle buttons once, then only updates aria-pressed. Keeping the
 * same elements lets CSS transitions run (sliding thumbs, ticks) and keeps focus.
 */
function toggleGroup(el: HTMLElement, build: () => string, isOn: (v: string) => boolean): void {
  if (!el.dataset.built) {
    el.innerHTML = build();
    el.dataset.built = '1';
  }
  for (const b of el.querySelectorAll<HTMLElement>('[data-value]')) b.setAttribute('aria-pressed', String(isOn(b.dataset.value ?? '')));
}

/** A segmented control with a sliding thumb (see .seg in components.css). */
function segmented(el: HTMLElement, action: string, options: readonly Option[], current: string | null): void {
  el.style.setProperty('--n', String(options.length));
  el.style.setProperty('--idx', String(Math.max(0, options.findIndex(([v]) => v === current))));
  toggleGroup(el, () => options.map(([v, label, sub]) =>
    `<button type="button" data-action="${action}" data-value="${v}" aria-pressed="false">${label}${sub ? `<small>${sub}</small>` : ''}</button>`
  ).join(''), (v) => v === current);
}

const checkButton = (action: string, v: string, label: string) =>
  `<button type="button" class="check" data-action="${action}" data-value="${v}" aria-pressed="false"><span class="box">${icon('check')}</span>${label}</button>`;

/* ---------- preference controls ---------- */

export function renderDiet(el: HTMLElement, diet: Diet): void {
  segmented(el, 'diet', DIET_OPTIONS, diet);
}

export function renderCook(el: HTMLElement, cookMode: CookMode | null): void {
  segmented(el, 'cook', COOK_OPTIONS, cookMode);
}

export function renderPhases(el: HTMLElement, phase: string | null): void {
  const active = phase || 'any';
  toggleGroup(el, () => PHASE_OPTIONS.map(([v, label, sub]) =>
    `<button type="button" class="opt" data-action="phase" data-value="${v}" aria-pressed="false">
      <span class="opt-ic">${icon(v)}</span>
      <span class="opt-txt"><b>${label}</b><small>${sub}</small></span>
      <span class="opt-tick">${icon('check')}</span>
    </button>`
  ).join(''), (v) => v === active);
}

export function renderNutrients(el: HTMLElement, nutrients: readonly string[]): void {
  toggleGroup(el, () => NUTRIENT_OPTIONS.map(([v, l]) => checkButton('nutrient', v, l)).join(''),
    (v) => nutrients.includes(v));
}

/** Allergy and don't-eat checkboxes; each toggles one tag in prefs.avoid. */
export function renderAvoid(allergyEl: HTMLElement, dontEatEl: HTMLElement, avoid: readonly string[]): void {
  const isOn = (v: string) => avoid.includes(v);
  toggleGroup(allergyEl, () => ALLERGENS.map(([v, l]) => checkButton('avoid', v, l)).join(''), isOn);
  toggleGroup(dontEatEl, () => DONT_EAT.map(([v, l]) => checkButton('avoid', v, l)).join(''), isOn);
}

/** The one-line summary on the main screen, and the count on the Preferences button. */
export function renderPrefsSummary(el: HTMLElement, countEl: HTMLElement, prefs: Prefs): void {
  const phase = PHASE_OPTIONS.find(([v]) => v === (prefs.phase || 'any'));
  const cook = COOK_OPTIONS.find(([v]) => v === prefs.cookMode);
  const avoidNames = [...ALLERGENS, ...DONT_EAT].filter(([v]) => prefs.avoid.includes(v)).map(([, l]) => l.toLowerCase());
  const parts = [
    prefs.phase && phase ? phase[1] : 'Any day',
    cook ? `${cook[1]} cook` : 'Any cook time',
    ...NUTRIENT_OPTIONS.filter(([v]) => prefs.nutrients.includes(v)).map(([, l]) => l),
    prefs.fridgeIngredients.length ? `Fridge: ${prefs.fridgeIngredients.join(', ')}` : '',
    avoidNames.length ? `No ${avoidNames.join(', ')}` : ''
  ].filter(Boolean);
  el.innerHTML = `${icon('sliders')}<span class="sum-text">${esc(parts.join(' · '))}</span><span class="sum-edit">Edit</span>`;
  el.setAttribute('aria-label', `Preferences: ${parts.join(', ')}. Edit`);

  const count = (prefs.phase ? 1 : 0) + prefs.nutrients.length + prefs.avoid.length + (prefs.fridgeIngredients.length ? 1 : 0);
  countEl.textContent = String(count);
  countEl.hidden = !count;
}

/* ---------- fridge ---------- */

export function renderFridge(chipsEl: HTMLElement, hintEl: HTMLElement, fridge: readonly string[], { matches, sample }: { matches: number; sample: boolean }): void {
  chipsEl.innerHTML = fridge.map((item) =>
    `<span class="chip">${esc(item)}<button type="button" data-action="remove-fridge" data-value="${esc(item)}" aria-label="Remove ${esc(item)}">${icon('close')}</button></span>`
  ).join('');
  if (!fridge.length) {
    hintEl.textContent = 'Add what you have at home. Recipes that use it come first.';
    return;
  }
  hintEl.innerHTML = `${matches} recipes use what you have.` +
    (sample ? ' This is a sample fridge: your first item replaces it.' : '') +
    ' <button type="button" class="link" data-action="clear-fridge">Clear fridge</button>';
}

/**
 * Autocomplete list. `items` are ingredient tags; `term` is highlighted in each.
 * `aliasOf` maps a tag to the name the user typed ("peas" -> "matar"), shown beside it.
 */
export function renderSuggestions(listEl: HTMLElement, inputEl: HTMLElement, items: readonly string[], active: number, term: string, aliasOf: Record<string, string> = {}): void {
  const open = items.length > 0;
  listEl.hidden = !open;
  inputEl.setAttribute('aria-expanded', String(open));
  if (!open) {
    listEl.innerHTML = '';
    inputEl.removeAttribute('aria-activedescendant');
    return;
  }
  const mark = (s: string) => {
    const i = s.indexOf(term);
    return i < 0 ? esc(s) : `${esc(s.slice(0, i))}<mark>${esc(s.slice(i, i + term.length))}</mark>${esc(s.slice(i + term.length))}`;
  };
  listEl.innerHTML = items.map((s, i) =>
    `<li role="option" id="sug-${i}" data-action="pick-suggestion" data-value="${esc(s)}" aria-selected="${i === active}">${aliasOf[s] ? `${esc(s)}<small class="alias">${mark(aliasOf[s])}</small>` : mark(s)}</li>`
  ).join('');
  if (active >= 0) inputEl.setAttribute('aria-activedescendant', `sug-${active}`);
  else inputEl.removeAttribute('aria-activedescendant');
}

/* ---------- protein widget ---------- */

const RING_R = 52;
const RING_C = 2 * Math.PI * RING_R;

/** Counts a number up or down to its new value. */
const frames = new WeakMap<HTMLElement, number>();
function countTo(el: HTMLElement, to: number): void {
  const from = Number(el.dataset.v ?? to);
  el.dataset.v = String(to);
  cancelAnimationFrame(frames.get(el) ?? 0);
  if (from === to || reducedMotion()) { el.textContent = String(to); return; }
  const t0 = performance.now();
  const step = (now: number) => {
    const p = Math.min(1, (now - t0) / 700);
    el.textContent = String(Math.round(from + (to - from) * (1 - (1 - p) ** 3)));
    if (p < 1) frames.set(el, requestAnimationFrame(step));
  };
  frames.set(el, requestAnimationFrame(step));
}

/** Updates the ring in place so the bar and the number animate between values. */
export interface ProteinEls {
  ringEl: HTMLElement;
  outEl: HTMLElement;
  statusEl: HTMLElement;
  gapBtn: HTMLButtonElement;
  noteEl: HTMLElement;
  inputEl: HTMLInputElement | null;
}

export function renderProtein({ ringEl, outEl, statusEl, gapBtn, noteEl, inputEl }: ProteinEls, status: ProteinStatus, note: string): void {
  if (!ringEl.querySelector('.bar')) {
    ringEl.innerHTML = `<svg viewBox="0 0 120 120" role="img" aria-labelledby="ring-label">
      <title id="ring-label"></title>
      <circle class="track" cx="60" cy="60" r="${RING_R}" fill="none" stroke-width="10"/>
      <circle class="bar" cx="60" cy="60" r="${RING_R}" fill="none" stroke-width="10" stroke-linecap="round"
        stroke-dasharray="${RING_C.toFixed(2)}" stroke-dashoffset="${RING_C.toFixed(2)}" transform="rotate(-90 60 60)"/>
    </svg>
    <div class="ring-label" aria-hidden="true"><span class="num"></span><small class="of"></small></div>`;
  }
  const bar = q<SVGCircleElement>(ringEl, '.bar');
  // Set the offset on the next frame so the first fill animates from empty.
  requestAnimationFrame(() => bar.setAttribute('stroke-dashoffset', (RING_C * (1 - status.percent / 100)).toFixed(2)));
  ringEl.classList.toggle('is-met', status.met);
  countTo(q(ringEl, '.num'), status.total);
  q(ringEl, '.of').textContent = `of ${status.target} g`;
  q(ringEl, 'title').textContent =
    `${status.total} of ${status.target} grams protein, ${status.percent} percent`;
  if (status.met && ringEl.dataset.met === 'false') pulse(ringEl, 'celebrate');
  ringEl.dataset.met = String(status.met);

  if (inputEl) {
    const min = Number(inputEl.min), max = Number(inputEl.max);
    const p = ((status.target - min) / (max - min)) * 100;
    inputEl.style.setProperty('--p', `${p}%`);
  }
  outEl.textContent = `${status.target} g`;
  statusEl.className = `status ${status.met ? 'met' : 'short'}`;
  statusEl.textContent = status.met
    ? (status.surplus ? `Goal met, ${status.surplus} g over` : 'Goal met')
    : `${status.shortfall} g short of your goal`;
  gapBtn.disabled = status.met;
  noteEl.hidden = !note;
  noteEl.textContent = note || '';
}

/* ---------- meal cards ---------- */

interface CardOpts {
  locked: boolean;
  fridge: readonly string[];
  isNew: boolean;
  order: number;
  newSides: ReadonlySet<string>;
}

function mealCard(slot: Slot, meal: Meal | undefined, { locked, fridge, isNew, order, newSides }: CardOpts): string {
  const { id: t, label } = slot;
  const slotTag = `<span class="slot">${slotIcon(slot)}${esc(label)}${slot.extra ? `<span class="when">${formatTime(slot.time)}</span>` : ''}</span>`;
  const remove = slot.extra
    ? `<button type="button" class="icon-btn remove" data-action="remove-slot" data-meal="${t}" aria-label="Remove ${esc(label)} from today" title="Remove">${icon('trash')}</button>` : '';
  if (!meal) {
    return `<article class="meal" id="meal-${t}"><div class="meal-head"><span class="kicker">${slotTag}</span></div><h3 class="meal-name">Nothing fits</h3><div class="meal-foot">${remove}</div></article>`;
  }
  const r = meal.recipe;
  const sideGrams = meal.sides.reduce((a, s) => a + s.proteinGrams, 0);
  const hits = matchFridge(r, fridge);
  const sep = '<span class="sep" aria-hidden="true">·</span>';
  const meta = [
    `<span><b>${r.proteinGrams} g</b> protein${sideGrams ? ` <span class="plus">+${sideGrams} g</span>` : ''}</span>`,
    r.cookMinutes ? `<span>${r.cookMinutes} min</span>` : '',
    `<span class="zone"><i class="dot"></i>${ZONE_LABELS[r.zone]}</span>`
  ].filter(Boolean).join(sep);
  const why = [
    hits.length ? `Uses your ${esc(hits.join(', '))}` : '',
    meal.swappedForProtein ? 'Picked for protein' : ''
  ].filter(Boolean).join(' · ');
  const relaxed = meal.relaxed?.length
    ? `<p class="why-line warn">${icon('info')}<span>Relaxed ${meal.relaxed.map((k) => RELAX_LABELS[k] || k).join(' and ')} to fill this meal</span></p>` : '';
  const sides = meal.sides.length ? `<ul class="sides" aria-label="Sides">${meal.sides.map((s) =>
    `<li class="side${newSides.has(`${t}:${s.id}`) ? ' is-new' : ''}"><span>+ ${esc(s.name)}</span><span class="g">${s.proteinGrams} g</span><button type="button" class="x" data-action="remove-side" data-meal="${t}" data-value="${esc(s.id)}" aria-label="Remove ${esc(s.name)} from ${esc(label)}">${icon('close')}</button></li>`
  ).join('')}</ul>` : '';

  return `<article class="meal zone-${r.zone}${locked ? ' is-locked' : ''}${isNew ? ' is-new' : ''}${slot.extra ? ' is-extra' : ''}" id="meal-${t}" data-meal="${t}" style="--i:${order}" aria-label="${esc(label)}: ${esc(r.name)}">
    <div class="meal-head">
      <span class="dish-art">${dishArt(r)}</span>
      <span class="kicker">
        ${slotTag}
        <span class="diet">${dietMark(r.diet)}${DIET_LABELS[r.diet]}</span>
      </span>
      ${r.custom ? '<span class="tag">Yours</span>' : ''}
    </div>
    <h3 class="meal-name"><span>${esc(r.name)}</span></h3>
    <p class="meta">${meta}</p>
    ${why ? `<p class="why-line">${icon('leaf')}<span>${why}</span></p>` : ''}
    ${relaxed}
    ${sides}
    <div class="meal-foot">
      <button type="button" class="icon-btn lock" data-action="lock" data-meal="${t}" ${pressed(locked)} aria-label="${locked ? 'Unlock' : 'Lock'} ${esc(label)}" title="${locked ? 'Unlock' : 'Lock'}">${icon(locked ? 'lock' : 'unlock')}</button>
      <button type="button" class="icon-btn" data-action="swap" data-meal="${t}" aria-label="Swap ${esc(label)}" title="Swap"${locked ? ' disabled' : ''}>${icon('swap')}</button>
      ${remove}
      <button type="button" class="link-btn" data-action="recipe" data-meal="${t}" aria-haspopup="dialog" aria-label="Recipe for ${esc(label)}">Recipe ${icon('arrow')}</button>
    </div>
  </article>`;
}

/**
 * @param {object[]}    slots     { id, label, time, extra } in time order
 * @param {Set<string>} changed   slots whose dish changed since the last render (animated in)
 * @param {Set<string>} newSides  "slot:sideId" keys of sides added since the last render
 */
export function renderMeals(el: HTMLElement, plan: Plan, { slots, locked, fridge, changed = new Set(), newSides = new Set() }: {
  slots: readonly Slot[];
  locked: readonly SlotId[];
  fridge: readonly string[];
  changed?: ReadonlySet<SlotId>;
  newSides?: ReadonlySet<string>;
}): void {
  let order = 0;
  el.removeAttribute('aria-busy');
  el.innerHTML = slots.map((slot) => mealCard(slot, plan[slot.id], {
    locked: locked.includes(slot.id), fridge, isNew: changed.has(slot.id),
    order: changed.has(slot.id) ? order++ : 0, newSides
  })).join('');
}

/* ---------- "More dishes" rows ---------- */

function altCard(t: SlotId, label: string, entry: Scored, k: number, { locked, fridge, fresh }: { locked: boolean; fridge: readonly string[]; fresh: boolean }): string {
  const r = entry.recipe;
  label = esc(label);
  const hits = matchFridge(r, fridge);
  return `<li class="alt zone-${r.zone}${fresh ? ' is-fresh' : ''}" style="--k:${k}" data-alt="${esc(r.id)}" data-meal="${t}">
    <div class="alt-top">
      <span class="dish-art">${dishArt(r)}</span>
      <span class="diet">${dietMark(r.diet)}${DIET_LABELS[r.diet]}</span>
    </div>
    <h4 class="alt-name">${esc(r.name)}</h4>
    <p class="meta"><span><b>${r.proteinGrams} g</b> protein</span>${r.cookMinutes ? `<span class="sep" aria-hidden="true">·</span><span>${r.cookMinutes} min</span>` : ''}</p>
    ${hits.length ? `<p class="why-line">${icon('leaf')}<span>Uses your ${esc(hits.join(', '))}</span></p>` : ''}
    <button type="button" class="btn sm soft" data-action="use-alt" data-value="${esc(r.id)}" data-meal="${t}" aria-label="Swap ${esc(r.name)} into ${label}"${locked ? ' disabled' : ''}>${icon(locked ? 'lock' : 'swap')}${locked ? `${label} locked` : 'Swap in'}</button>
  </li>`;
}

/**
 * One horizontal row per meal of the day.
 * @param {{slot: object, current: string, alts: object[]}[]} rows
 * @param {boolean} fresh  the lists changed, so the cards animate in and rows scroll back
 */
export function renderExplore(el: HTMLElement, rows: readonly ExploreRow[], { locked, fridge, fresh }: { locked: readonly SlotId[]; fridge: readonly string[]; fresh: boolean }): void {
  const scrollLeft: Record<string, number> = Object.fromEntries([...el.querySelectorAll<HTMLElement>('.rail')].map((r) => [r.dataset.row ?? '', r.scrollLeft]));
  el.innerHTML = rows.map(({ slot, current, alts }) => {
    const t = slot.id;
    const label = esc(slot.label);
    return `<div class="row" id="row-${t}">
      <div class="row-head">
        <h3>${slotIcon(slot)}${label}</h3>
        <span class="hint">${current ? `Instead of ${esc(current)}` : ''}</span>
        <span class="row-nav">
          <button type="button" class="icon-btn" data-scroll="-1" data-row="${t}" aria-label="Scroll ${label} dishes back">${icon('arrow', 'i flip')}</button>
          <button type="button" class="icon-btn" data-scroll="1" data-row="${t}" aria-label="Scroll ${label} dishes forward">${icon('arrow')}</button>
        </span>
      </div>
      ${alts.length
        ? `<ul class="rail" data-row="${t}" aria-label="More ${label} dishes">${alts.map((a, k) => altCard(t, slot.label, a, k, { locked: locked.includes(t), fridge, fresh })).join('')}</ul>`
        : '<p class="hint">Nothing else fits these settings.</p>'}
    </div>`;
  }).join('');
  if (!fresh) for (const r of el.querySelectorAll<HTMLElement>('.rail')) r.scrollLeft = scrollLeft[r.dataset.row ?? ''] || 0;
}

export function renderError(el: HTMLElement, message: string): void {
  el.removeAttribute('aria-busy');
  el.innerHTML = `<p class="error">${esc(message)}</p>`;
}

/* ---------- recipe sheet ---------- */

/**
 * @param {object} slot  { id, label, time, extra } of the meal this recipe is for
 * @param {object} [opts]
 * @param {{locked: boolean, current: string}} [opts.swapInto]  set when previewing a dish from
 *   the "More dishes" rows: adds a footer button that swaps it into that slot
 */
export function renderRecipe(dialogEl: HTMLElement, meal: Meal, fridge: readonly string[], slot: Slot, { swapInto = null }: { swapInto?: { locked: boolean; current: string } | null } = {}): void {
  const r = meal.recipe;
  const label = esc(slot.label);
  const inFridge = (ing: string) => matchFridge({ ingredients: [ing] }, fridge).length > 0;
  const b = meal.breakdown;
  const why = b ? [
    b.phase && 'matches your mood',
    b.nutrients && 'has the nutrients you picked',
    b.fridge && 'uses your fridge',
    b.repeat && 'adds variety to the day'
  ].filter(Boolean) : [];

  dialogEl.innerHTML = `<div class="sheet-in" style="--zone:var(--zone-${r.zone})">
    <header class="sheet-head">
      <span class="grab" aria-hidden="true"></span>
      <span class="dish-art lg">${dishArt(r)}</span>
      <div class="sheet-title">
        <p class="eyebrow">${slotIcon(slot)}${label}${slot.extra ? ` · ${formatTime(slot.time)}` : ''}</p>
        <h2 id="recipe-title">${esc(r.name)}</h2>
        <p class="r-meta">
          <span><b>${r.custom ? '~' : ''}${r.proteinGrams} g</b> protein</span>
          ${r.cookMinutes ? `<span><b>${r.cookMinutes}</b> min</span>` : ''}
          <span class="diet">${dietMark(r.diet)}${DIET_LABELS[r.diet]}</span>
          <span class="zone"><i class="dot"></i>${ZONE_LABELS[r.zone]}</span>
        </p>
      </div>
      <button type="button" class="icon-btn" data-close aria-label="Close recipe">${icon('close')}</button>
    </header>
    <div class="sheet-body">
      ${r.custom ? `<p class="note-box">${r.steps.length ? 'One of your own dishes.' : 'One of your own dishes, so you know how to make it.'} Protein and allergens are estimated from its name${r.steps.length ? ' and recipe' : ''}. <a href="my-meals.html">${r.steps.length ? 'Edit' : 'Add the recipe'} on My dishes</a></p>` : ''}
      ${r.ingredients.length ? `<h3 class="sec-title">${r.custom ? `Spotted in the ${r.steps.length ? 'recipe' : 'name'}` : 'Ingredients'}</h3>
      <ul class="ing-list">${r.ingredients.map((g) => `<li>${esc(g)}${inFridge(g) ? '<span class="have">in fridge</span>' : ''}</li>`).join('')}</ul>` : ''}
      ${r.steps.length ? `<h3 class="sec-title">Steps</h3>
      <ol class="steps">${r.steps.map((s, k) => `<li style="--k:${k}">${esc(s)}</li>`).join('')}</ol>` : ''}
      ${meal.sides.length ? `<h3 class="sec-title">On the side</h3><ul class="ing-list one-col">${meal.sides.map((s) => `<li>${esc(s.name)} <span class="muted">(${esc(s.serving)}) · ${s.proteinGrams} g</span></li>`).join('')}</ul>` : ''}
      ${why.length ? `<p class="why">${swapInto ? 'Ranked high because it' : 'Picked because it'} ${esc(why.join(', '))}.</p>` : ''}
    </div>
    ${swapInto ? `<footer class="sheet-foot">
      <span class="hint">${swapInto.locked ? `Unlock ${label} to swap` : `Replaces ${esc(swapInto.current)}`}</span>
      <button type="button" class="btn main" data-action="use-alt" data-value="${esc(r.id)}" data-meal="${slot.id}" data-close${swapInto.locked ? ' disabled' : ''}>${icon('swap')}Swap into ${label}</button>
    </footer>` : ''}
  </div>`;
}
