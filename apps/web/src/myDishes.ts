/**
 * myDishes.ts
 * The "My dishes" page: add, edit and delete the user's own dishes.
 * The form asks only for a name and meal types; the recipe text is optional. Diet,
 * protein and allergens are guessed from the name (and recipe) by inferEngine, and
 * the user can correct diet and protein.
 */

import { loadLibrary } from './data/library.ts';
import { loadCustomDishes, saveCustomDishes, newDishId } from './data/customDishes.ts';
import { buildCustomRecipe, ALLERGENS, DONT_EAT } from '@thali/engine';
import { esc, MEAL_LABELS } from './ui/renderers.ts';
import { byId as $, reducedMotion } from './ui/dom.ts';
import { mountAccountMenu } from './ui/accountMenu.ts';
import type { CustomDish, Diet, MealType, Recipe } from '@thali/engine';

const DIET_LABELS: Record<string, string> = { vegan: 'Vegan', veg: 'Veg', eggetarian: 'Veg + egg', 'non-veg': 'Non-veg' };
const TAG_LABELS: Record<string, string> = Object.fromEntries([...ALLERGENS, ...DONT_EAT]);

const form = $<HTMLFormElement>('meal-form');
let meals = loadCustomDishes();
let vocabulary: string[] = [];
let editingId: string | null = null;
let lastDeleted: { meal: CustomDish; index: number } | null = null;

/* ---------- reading the form ---------- */

interface FormValues {
  name: string;
  mealType: MealType[];
  diet: Diet | null;
  proteinGrams: number | null;
  recipe: string;
}

function readForm(): FormValues {
  const name = $<HTMLInputElement>('meal-name').value.trim().replace(/\s+/g, ' ');
  const mealType = [...form.querySelectorAll<HTMLInputElement>('input[name="mealType"]:checked')].map((i) => i.value as MealType);
  const diet = (form.querySelector<HTMLInputElement>('input[name="diet"]:checked')?.value || null) as Diet | null;
  const raw = $<HTMLInputElement>('meal-protein').value.trim();
  const proteinGrams = raw === '' ? null : Math.round(Number(raw));
  const recipe = $<HTMLTextAreaElement>('meal-recipe').value.trim();
  return { name, mealType, diet, proteinGrams, recipe };
}

function validate({ name, mealType, proteinGrams }: FormValues): [field: string, message: string] | null {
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

function describe(recipe: Recipe): string {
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

function showToast(html: string): void {
  const t = $('toast');
  t.hidden = !html;
  t.innerHTML = html || '';
}

/* ---------- actions ---------- */

function persist() {
  if (!saveCustomDishes(meals)) {
    showToast('This browser would not save your dishes. Private browsing can block storage.');
  }
}

function resetForm() {
  form.reset();
  editingId = null;
  $('form-title').textContent = 'Add a dish';
  $<HTMLButtonElement>('save').textContent = 'Save dish';
  $<HTMLButtonElement>('cancel-edit').hidden = true;
  $<HTMLDetailsElement>('more').open = false;
  $('form-error').textContent = '';
  renderGuess();
}

function startEdit(id: string): void {
  const m = meals.find((x) => x.id === id);
  if (!m) return;
  editingId = id;
  $<HTMLInputElement>('meal-name').value = m.name;
  for (const i of form.querySelectorAll<HTMLInputElement>('input[name="mealType"]')) i.checked = m.mealType.includes(i.value as MealType);
  const dietInput = form.querySelector<HTMLInputElement>(`input[name="diet"][value="${m.diet || ''}"]`);
  if (dietInput) dietInput.checked = true;
  $<HTMLInputElement>('meal-protein').value = typeof m.proteinGrams === 'number' && Number.isFinite(m.proteinGrams) ? String(m.proteinGrams) : '';
  $<HTMLTextAreaElement>('meal-recipe').value = m.recipe || '';
  $<HTMLDetailsElement>('more').open = Boolean(m.diet || Number.isFinite(m.proteinGrams));
  $('form-title').textContent = 'Edit dish';
  $<HTMLButtonElement>('save').textContent = 'Save changes';
  $<HTMLButtonElement>('cancel-edit').hidden = false;
  renderGuess();
  $<HTMLInputElement>('meal-name').focus();
  $<HTMLInputElement>('meal-name').scrollIntoView({ block: 'center', behavior: 'smooth' });
}

function onSubmit(e: SubmitEvent): void {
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
    meals = [{ id: newDishId(), ...saved, createdAt: new Date().toISOString() }, ...meals];
    showToast(`Added <b>${esc(f.name)}</b>. It will show up when you shuffle. <a href="index.html">Go to planner</a>`);
  }
  persist();
  resetForm();
  renderList();
  $<HTMLInputElement>('meal-name').focus();
}

function onListClick(e: MouseEvent): void {
  const target = e.target as HTMLElement;
  const edit = target.closest<HTMLElement>('[data-edit]');
  const del = target.closest<HTMLElement>('[data-delete]');
  if (edit?.dataset.edit) startEdit(edit.dataset.edit);
  if (del) {
    const i = meals.findIndex((m) => m.id === del.dataset.delete);
    if (i < 0) return;
    lastDeleted = { meal: meals[i], index: i };
    meals = meals.filter((_, k) => k !== i);
    if (editingId === lastDeleted.meal.id) resetForm();
    persist();
    renderList();
    showToast(`Deleted <b>${esc(lastDeleted.meal.name)}</b>. <button type="button" class="link" id="undo-delete">Undo</button>`);
    $<HTMLButtonElement>('undo-delete').focus();
  }
}

function onToastClick(e: MouseEvent): void {
  if ((e.target as HTMLElement).id !== 'undo-delete' || !lastDeleted) return;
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
  $<HTMLInputElement>('meal-name').focus({ preventScroll: true });
  $<HTMLInputElement>('meal-name').closest('.card')?.scrollIntoView({ block: 'start', behavior: reducedMotion() ? 'auto' : 'smooth' });
}

async function boot() {
  form.addEventListener('submit', onSubmit);
  form.addEventListener('input', () => { $('form-error').textContent = ''; renderGuess(); });
  $<HTMLButtonElement>('cancel-edit').addEventListener('click', resetForm);
  $('new-dish').addEventListener('click', focusNewDish);
  void mountAccountMenu($('account'));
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
