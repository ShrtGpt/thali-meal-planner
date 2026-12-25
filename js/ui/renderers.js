/**
 * renderers.js
 * DOM rendering only. Each function takes plain state and writes markup into an
 * element; none of them changes app state. Buttons carry data-action / data-value /
 * data-meal attributes, and app.js handles their clicks through one delegated listener.
 * Every value that comes from data is escaped before it joins HTML.
 */

import { MEAL_TYPES, matchFridge } from '../engine/filterEngine.js';

export const DIET_OPTIONS = [
  ['vegan', 'Vegan'],
  ['veg', 'Veg'],
  ['eggetarian', 'Veg + egg'],
  ['non-veg', 'Non-veg']
];
export const COOK_OPTIONS = [
  ['quick', 'Quick', 'up to 20 min'],
  ['standard', 'Standard', 'up to 45 min'],
  ['slow', 'Slow cook', 'any time']
];
export const PHASE_OPTIONS = [
  ['any', 'Any day', 'No preference'],
  ['high_protein', 'High protein', 'Paneer, eggs, dals, meat'],
  ['comfort', 'Comfort', 'Warm and homely'],
  ['light', 'Light', 'Easy on the stomach'],
  ['fresh', 'Fresh', 'Crunchy and bright']
];
export const NUTRIENT_OPTIONS = [
  ['iron', 'Iron'], ['fiber', 'Fiber'], ['calcium', 'Calcium'], ['magnesium', 'Magnesium'],
  ['zinc', 'Zinc'], ['b12', 'B12'], ['omega3', 'Omega-3'], ['vitamin_c', 'Vitamin C']
];
export const MEAL_LABELS = { breakfast: 'Breakfast', lunch: 'Lunch', dinner: 'Dinner' };
const ZONE_LABELS = { grain: 'Grain', pulse: 'Pulse', sabzi: 'Sabzi', protein_main: 'Protein-rich' };
const DIET_LABELS = { vegan: 'Vegan', veg: 'Veg', eggetarian: 'Egg', 'non-veg': 'Non-veg' };
const RELAX_LABELS = { fridge: 'fridge', cookMode: 'cook time', mealType: 'meal type' };

export const esc = (v) => String(v).replace(/[&<>"']/g, (c) =>
  ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const pressed = (on) => `aria-pressed="${on ? 'true' : 'false'}"`;

/* ---------- icons ---------- */

const PHASE_ICONS = {
  any: '<circle cx="14" cy="14" r="10" fill="none" stroke="currentColor" stroke-width="2.5"/><circle cx="14" cy="14" r="4" fill="currentColor"/>',
  high_protein: '<rect x="3" y="11" width="4" height="6" rx="1.5" fill="currentColor"/><rect x="21" y="11" width="4" height="6" rx="1.5" fill="currentColor"/><rect x="7" y="8" width="3" height="12" rx="1.5" fill="currentColor"/><rect x="18" y="8" width="3" height="12" rx="1.5" fill="currentColor"/><rect x="10" y="12.5" width="8" height="3" fill="currentColor"/>',
  comfort: '<path d="M4 14h20a10 9 0 0 1-20 0z" fill="currentColor"/><path d="M10 4c-2 2 2 3 0 6M15 3c-2 2 2 3 0 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>',
  light: '<path d="M5 23C5 12 12 5 24 5c0 12-7 19-19 18z" fill="currentColor"/><path d="M7 21L18 10" stroke="var(--soft)" stroke-width="2" stroke-linecap="round"/>',
  fresh: '<path d="M14 3c5 7 8 11 8 15a8 8 0 0 1-16 0c0-4 3-8 8-15z" fill="currentColor"/>'
};
const phaseIcon = (k) => `<svg viewBox="0 0 28 28" aria-hidden="true">${PHASE_ICONS[k]}</svg>`;

/** A steel katori filled with food coloured by the recipe's zone. */
export function bowlIcon(zone) {
  return `<svg class="bowl" viewBox="0 0 64 64" aria-hidden="true">
    <ellipse cx="33" cy="55" rx="22" ry="4" fill="currentColor" opacity=".12"/>
    <path d="M6 28h52c0 14-11.6 24-26 24S6 42 6 28z" fill="var(--steel)"/>
    <path d="M10 34c4 9 12 14 22 14" fill="none" stroke="#ffffff" stroke-opacity=".55" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="32" cy="28" rx="26" ry="7" fill="#e6e9ec"/>
    <ellipse cx="32" cy="28" rx="22" ry="5.2" fill="var(--zone-${zone})"/>
    <circle cx="25" cy="27" r="1.7" fill="#2f6b1f"/><circle cx="35" cy="29.4" r="1.5" fill="#2f6b1f"/><circle cx="41" cy="26.6" r="1.3" fill="#2f6b1f"/>
  </svg>`;
}

/** Indian-style food mark: green dot for veg and vegan, amber for egg, brown triangle for non-veg. */
function dietMark(diet) {
  if (diet === 'non-veg') {
    return '<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1" y="1" width="14" height="14" rx="2" fill="none" stroke="#8a3b12" stroke-width="2"/><path d="M8 4l4.2 7H3.8z" fill="#8a3b12"/></svg>';
  }
  const c = diet === 'eggetarian' ? '#d18b06' : '#1f8a3c';
  return `<svg viewBox="0 0 16 16" aria-hidden="true"><rect x="1" y="1" width="14" height="14" rx="2" fill="none" stroke="${c}" stroke-width="2"/><circle cx="8" cy="8" r="3.6" fill="${c}"/></svg>`;
}

/* ---------- preference controls ---------- */

export function renderDiet(el, diet) {
  el.innerHTML = DIET_OPTIONS.map(([v, label]) =>
    `<button type="button" data-action="diet" data-value="${v}" ${pressed(diet === v)}>${label}</button>`
  ).join('');
}

export function renderPhases(el, phase) {
  const active = phase || 'any';
  el.innerHTML = PHASE_OPTIONS.map(([v, label, sub]) =>
    `<button type="button" class="phase" data-action="phase" data-value="${v}" ${pressed(active === v)}>${phaseIcon(v)}<b>${label}</b><small>${sub}</small></button>`
  ).join('');
}

export function renderCook(el, cookMode) {
  el.innerHTML = COOK_OPTIONS.map(([v, label, sub]) =>
    `<button type="button" class="pill" data-action="cook" data-value="${v}" ${pressed(cookMode === v)}>${label} <small>${sub}</small></button>`
  ).join('');
}

export function renderNutrients(el, nutrients) {
  el.innerHTML = NUTRIENT_OPTIONS.map(([v, label]) =>
    `<button type="button" class="pill" data-action="nutrient" data-value="${v}" ${pressed(nutrients.includes(v))}>${label}</button>`
  ).join('');
}

/* ---------- fridge ---------- */

export function renderFridge(chipsEl, hintEl, fridge, { matches, sample }) {
  chipsEl.innerHTML = fridge.map((item) =>
    `<span class="chip">${esc(item)}<button type="button" data-action="remove-fridge" data-value="${esc(item)}" aria-label="Remove ${esc(item)}">×</button></span>`
  ).join('');
  if (!fridge.length) {
    hintEl.textContent = 'Add what you have at home. Recipes that use it come first.';
    return;
  }
  hintEl.innerHTML = `${matches} recipes use what you have.` +
    (sample ? ' This is a sample fridge: your first item replaces it.' : '') +
    ' <button type="button" class="link" data-action="clear-fridge">Clear fridge</button>';
}

/** Autocomplete list. `items` are strings; `term` is highlighted in each. */
export function renderSuggestions(listEl, inputEl, items, active, term) {
  const open = items.length > 0;
  listEl.hidden = !open;
  inputEl.setAttribute('aria-expanded', String(open));
  if (!open) {
    listEl.innerHTML = '';
    inputEl.removeAttribute('aria-activedescendant');
    return;
  }
  const mark = (s) => {
    const i = s.indexOf(term);
    return i < 0 ? esc(s) : `${esc(s.slice(0, i))}<mark>${esc(s.slice(i, i + term.length))}</mark>${esc(s.slice(i + term.length))}`;
  };
  listEl.innerHTML = items.map((s, i) =>
    `<li role="option" id="sug-${i}" data-action="pick-suggestion" data-value="${esc(s)}" aria-selected="${i === active}">${mark(s)}</li>`
  ).join('');
  if (active >= 0) inputEl.setAttribute('aria-activedescendant', `sug-${active}`);
  else inputEl.removeAttribute('aria-activedescendant');
}

/* ---------- protein widget ---------- */

const RING_R = 50;
const RING_C = 2 * Math.PI * RING_R;

/** Updates the ring in place so the bar animates between values. */
export function renderProtein({ ringEl, outEl, statusEl, gapBtn, noteEl }, status, note) {
  if (!ringEl.querySelector('.bar')) {
    ringEl.innerHTML = `<svg viewBox="0 0 120 120" role="img" aria-labelledby="ring-label">
      <title id="ring-label"></title>
      <circle class="track" cx="60" cy="60" r="${RING_R}" fill="none" stroke-width="12"/>
      <circle class="bar" cx="60" cy="60" r="${RING_R}" fill="none" stroke-width="12" stroke-linecap="round"
        stroke-dasharray="${RING_C.toFixed(2)}" stroke-dashoffset="${RING_C.toFixed(2)}" transform="rotate(-90 60 60)"/>
      <text class="num" x="60" y="64" text-anchor="middle"></text>
      <text class="of" x="60" y="82" text-anchor="middle"></text>
    </svg>`;
  }
  const bar = ringEl.querySelector('.bar');
  bar.setAttribute('stroke-dashoffset', (RING_C * (1 - status.percent / 100)).toFixed(2));
  bar.setAttribute('stroke', status.met ? 'var(--leaf)' : 'var(--chili)');
  ringEl.querySelector('.num').textContent = `${status.total}g`;
  ringEl.querySelector('.of').textContent = `${status.percent}% of ${status.target}g`;
  ringEl.querySelector('title').textContent =
    `${status.total} of ${status.target} grams protein, ${status.percent} percent`;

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

function mealCard(t, meal, { locked, fridge, isNew }) {
  if (!meal) {
    return `<article class="meal" id="meal-${t}"><span class="slot">${MEAL_LABELS[t]}</span><h3 class="meal-name">Nothing fits</h3></article>`;
  }
  const r = meal.recipe;
  const label = MEAL_LABELS[t];
  const sideGrams = meal.sides.reduce((a, s) => a + s.proteinGrams, 0);
  const hits = matchFridge(r, fridge);
  const notes = [
    hits.length ? `<span class="note fridge">Uses your ${esc(hits.join(', '))}</span>` : '',
    meal.swappedForProtein ? '<span class="note fridge">Swapped in for protein</span>' : '',
    meal.relaxed?.length ? `<span class="note warn">Relaxed ${meal.relaxed.map((k) => RELAX_LABELS[k] || k).join(' and ')}</span>` : ''
  ].join('');
  const sides = meal.sides.map((s) =>
    `<span class="side">+ ${esc(s.name)}, ${s.proteinGrams} g<button type="button" data-action="remove-side" data-meal="${t}" data-value="${esc(s.id)}" aria-label="Remove ${esc(s.name)} from ${label}">×</button></span>`
  ).join('');

  return `<article class="meal${locked ? ' is-locked' : ''}${isNew ? ' is-new' : ''}" id="meal-${t}" aria-label="${label}: ${esc(r.name)}">
    <div class="meal-top">
      ${bowlIcon(r.zone)}
      <div class="kicker">
        <span class="slot">${label}</span>
        <span class="diet">${dietMark(r.diet)}${DIET_LABELS[r.diet]}</span>
      </div>
      ${locked ? '<span class="lock-badge">Locked</span>' : ''}
    </div>
    <h3 class="meal-name">${esc(r.name)}</h3>
    <dl class="facts">
      <div><dt>Protein</dt><dd>${r.proteinGrams} g${sideGrams ? `<span>+${sideGrams} g sides</span>` : ''}</dd></div>
      <div><dt>Cook time</dt><dd>${r.cookMinutes} min</dd></div>
      <div><dt>Type</dt><dd>${ZONE_LABELS[r.zone]}</dd></div>
    </dl>
    ${notes ? `<div class="notes">${notes}</div>` : ''}
    ${sides ? `<div class="sides">${sides}</div>` : ''}
    <div class="meal-actions">
      <button type="button" class="btn sm" data-action="lock" data-meal="${t}" ${pressed(locked)} aria-label="${locked ? 'Unlock' : 'Lock'} ${label}">${locked ? 'Unlock' : 'Lock'}</button>
      <button type="button" class="btn sm" data-action="swap" data-meal="${t}" aria-label="Swap ${label}"${locked ? ' disabled' : ''}>Swap</button>
      <button type="button" class="btn sm" data-action="recipe" data-meal="${t}" aria-haspopup="dialog" aria-label="Recipe for ${label}">Recipe</button>
    </div>
  </article>`;
}

/**
 * @param {Set<string>} changed  meal types whose dish changed since the last render (animated)
 */
export function renderMeals(el, plan, { locked, fridge, changed = new Set() }) {
  el.innerHTML = MEAL_TYPES.map((t) =>
    mealCard(t, plan[t], { locked: locked.includes(t), fridge, isNew: changed.has(t) })
  ).join('');
}

export function renderError(el, message) {
  el.innerHTML = `<p class="error">${esc(message)}</p>`;
}

/* ---------- recipe sheet ---------- */

export function renderRecipe(dialogEl, meal, fridge) {
  const r = meal.recipe;
  const inFridge = (ing) => matchFridge({ ingredients: [ing] }, fridge).length > 0;
  const b = meal.breakdown;
  const why = b ? [
    b.phase && `+${b.phase} phase`,
    b.nutrients && `+${b.nutrients} nutrients`,
    b.fridge && `+${b.fridge} fridge`,
    b.repeat && `${b.repeat} repeat`,
    b.recent && `${b.recent} recent`
  ].filter(Boolean) : [];

  dialogEl.innerHTML = `<form method="dialog" class="sheet-in">
    <header class="sheet-head">
      <div>
        <p>${MEAL_LABELS[meal.mealType]} · ${r.cookMinutes} min · ${r.proteinGrams} g protein</p>
        <h2 id="recipe-title">${esc(r.name)}</h2>
      </div>
      <button class="icon-btn" value="close" aria-label="Close recipe">×</button>
    </header>
    <div class="sheet-body">
      <h3>Ingredients</h3>
      <ul>${r.ingredients.map((g) => `<li>${esc(g)}${inFridge(g) ? '<span class="have">in your fridge</span>' : ''}</li>`).join('')}</ul>
      <h3>Steps</h3>
      <ol>${r.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>
      ${meal.sides.length ? `<h3>On the side</h3><ul>${meal.sides.map((s) => `<li>${esc(s.name)} (${esc(s.serving)}), ${s.proteinGrams} g protein</li>`).join('')}</ul>` : ''}
      ${why.length ? `<p class="why">Why this dish: ${esc(why.join(' · '))}</p>` : ''}
    </div>
  </form>`;
}
