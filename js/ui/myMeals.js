/**
 * myMeals.js
 * The "My dishes" page: add, edit and delete the user's own dishes.
 * The form asks only for a name and meal types; the recipe text is optional. Diet,
 * protein and allergens are guessed from the name (and recipe) by inferEngine, and
 * the user can correct diet and protein.
 */

import { loadLibrary } from '../data/library.js';
import { loadCustomMeals, saveCustomMeals, newMealId } from '../data/customMeals.js';
import { buildCustomRecipe, ALLERGENS, DONT_EAT } from '../engine/inferEngine.js';
import { esc, MEAL_LABELS } from './renderers.js';

const DIET_LABELS = { vegan: 'Vegan', veg: 'Veg', eggetarian: 'Veg + egg', 'non-veg': 'Non-veg' };
const TAG_LABELS = Object.fromEntries([...ALLERGENS, ...DONT_EAT]);

const $ = (id) => document.getElementById(id);
const form = $('meal-form');
let meals = loadCustomMeals();
let vocabulary = [];
let editingId = null;
let lastDeleted = null;

/* ---------- reading the form ---------- */

function readForm() {
  const name = $('meal-name').value.trim().replace(/\s+/g, ' ');
  const mealType = [...form.querySelectorAll('input[name="mealType"]:checked')].map((i) => i.value);
  const diet = form.querySelector('input[name="diet"]:checked')?.value || null;
  const raw = $('meal-protein').value.trim();
  const proteinGrams = raw === '' ? null : Math.round(Number(raw));
  const recipe = $('meal-recipe').value.trim();
  return { name, mealType, diet, proteinGrams, recipe };
}

function validate({ name, mealType, proteinGrams }) {
  if (!name) return ['meal-name', 'Give the dish a name.'];
  if (!mealType.length) return ['mt-breakfast', 'Pick at least one meal it is good for.'];
  if (proteinGrams !== null && !(proteinGrams >= 0 && proteinGrams <= 80)) {
    return ['meal-protein', 'Protein should be a number from 0 to 80.'];
  }
  const clash = meals.find((m) => m.id !== editingId && m.name.toLowerCase() === name.toLowerCase());
  if (clash) return ['meal-name', `You already have "${clash.name}".`];
  return null;
}

/* ---------- rendering ---------- */

function describe(recipe) {
  const tags = recipe.contains.map((t) => TAG_LABELS[t]);
  return [
    DIET_LABELS[recipe.diet],
    `about ${recipe.proteinGrams} g protein`,
    tags.length ? `contains ${tags.join(', ').toLowerCase()}` : `no allergens spotted in the name${recipe.steps.length ? ' or recipe' : ''}`
  ].join(' · ');
}

function renderGuess() {
  const f = readForm();
  const el = $('guess');
  if (!f.name) {
    el.textContent = 'Just the name and meal type. We guess the rest from the name.';
    return;
  }
  const r = buildCustomRecipe({ ...f, id: 'preview', mealType: f.mealType.length ? f.mealType : ['lunch'] }, vocabulary);
  el.innerHTML = `We'll treat it as <b>${esc(describe(r))}</b>.`;
}

function renderList() {
  $('list-meta').textContent = meals.length
    ? `${meals.length} ${meals.length === 1 ? 'dish' : 'dishes'} in your shuffle`
    : '';
  if (!meals.length) {
    $('mine-list').innerHTML = '<li class="empty">No dishes yet. Add a dish your family makes and it joins the thali shuffle.</li>';
    return;
  }
  $('mine-list').innerHTML = meals.map((m) => {
    const r = buildCustomRecipe(m, vocabulary);
    return `<li class="mine-item" id="item-${esc(m.id)}">
      <div>
        <h3>${esc(m.name)}</h3>
        <p class="hint">${m.mealType.map((t) => MEAL_LABELS[t]).join(', ')} · ${esc(describe(r))}${r.steps.length ? ` · ${r.steps.length} ${r.steps.length === 1 ? 'step' : 'steps'}` : ''}</p>
      </div>
      <div class="mine-actions">
        <button type="button" class="btn sm" data-edit="${esc(m.id)}" aria-label="Edit ${esc(m.name)}">Edit</button>
        <button type="button" class="btn sm" data-delete="${esc(m.id)}" aria-label="Delete ${esc(m.name)}">Delete</button>
      </div>
    </li>`;
  }).join('');
}

function showToast(html) {
  const t = $('toast');
  t.hidden = !html;
  t.innerHTML = html || '';
}

/* ---------- actions ---------- */

function persist() {
  if (!saveCustomMeals(meals)) {
    showToast('This browser would not save your dishes. Private browsing can block storage.');
  }
}

function resetForm() {
  form.reset();
  editingId = null;
  $('form-title').textContent = 'Add a dish';
  $('save').textContent = 'Save dish';
  $('cancel-edit').hidden = true;
  $('more').open = false;
  $('form-error').textContent = '';
  renderGuess();
}

function startEdit(id) {
  const m = meals.find((x) => x.id === id);
  if (!m) return;
  editingId = id;
  $('meal-name').value = m.name;
  for (const i of form.querySelectorAll('input[name="mealType"]')) i.checked = m.mealType.includes(i.value);
  const dietInput = form.querySelector(`input[name="diet"][value="${m.diet || ''}"]`);
  if (dietInput) dietInput.checked = true;
  $('meal-protein').value = Number.isFinite(m.proteinGrams) ? m.proteinGrams : '';
  $('meal-recipe').value = m.recipe || '';
  $('more').open = Boolean(m.diet || Number.isFinite(m.proteinGrams));
  $('form-title').textContent = 'Edit dish';
  $('save').textContent = 'Save changes';
  $('cancel-edit').hidden = false;
  renderGuess();
  $('meal-name').focus();
  $('meal-name').scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function onSubmit(e) {
  e.preventDefault();
  const f = readForm();
  const problem = validate(f);
  if (problem) {
    $('form-error').textContent = problem[1];
    $(problem[0]).focus();
    return;
  }
  const { recipe, ...rest } = f;
  // Only store the recipe when there is one, so older entries stay as they were.
  const saved = { ...rest, diet: f.diet || null, ...(recipe ? { recipe } : {}) };
  if (editingId) {
    meals = meals.map((m) => {
      if (m.id !== editingId) return m;
      const { recipe: _old, ...kept } = m;
      return { ...kept, ...saved };
    });
    showToast(`Saved changes to <b>${esc(f.name)}</b>.`);
  } else {
    meals = [{ id: newMealId(), ...saved, createdAt: new Date().toISOString() }, ...meals];
    showToast(`Added <b>${esc(f.name)}</b>. It will show up when you shuffle. <a href="index.html">Go to planner</a>`);
  }
  persist();
  resetForm();
  renderList();
  $('meal-name').focus();
}

function onListClick(e) {
  const edit = e.target.closest('[data-edit]');
  const del = e.target.closest('[data-delete]');
  if (edit) startEdit(edit.dataset.edit);
  if (del) {
    const i = meals.findIndex((m) => m.id === del.dataset.delete);
    if (i < 0) return;
    lastDeleted = { meal: meals[i], index: i };
    meals = meals.filter((_, k) => k !== i);
    if (editingId === lastDeleted.meal.id) resetForm();
    persist();
    renderList();
    showToast(`Deleted <b>${esc(lastDeleted.meal.name)}</b>. <button type="button" class="link" id="undo-delete">Undo</button>`);
    $('undo-delete').focus();
  }
}

function onToastClick(e) {
  if (e.target.id !== 'undo-delete' || !lastDeleted) return;
  meals.splice(lastDeleted.index, 0, lastDeleted.meal);
  const name = lastDeleted.meal.name;
  lastDeleted = null;
  persist();
  renderList();
  showToast(`Restored <b>${esc(name)}</b>.`);
}

/** "Add a dish": a clean form, scrolled into view with the name field focused. */
function focusNewDish() {
  if (editingId) resetForm();
  $('meal-name').focus({ preventScroll: true });
  $('meal-name').closest('.card').scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
}

async function boot() {
  form.addEventListener('submit', onSubmit);
  form.addEventListener('input', () => { $('form-error').textContent = ''; renderGuess(); });
  $('cancel-edit').addEventListener('click', resetForm);
  $('new-dish').addEventListener('click', focusNewDish);
  $('mine-list').addEventListener('click', onListClick);
  $('toast').addEventListener('click', onToastClick);
  renderGuess();
  renderList();
  if (location.hash === '#add') focusNewDish();
  try {
    ({ vocabulary } = await loadLibrary());
  } catch {
    vocabulary = []; // guesses still work from the name; only ingredient spotting is lost
  }
  renderGuess();
  renderList();
}

boot();
