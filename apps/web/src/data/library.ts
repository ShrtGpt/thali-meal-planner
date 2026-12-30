/**
 * library.ts
 * The single place the app gets its recipe and side data from: the API's
 * /api/v1/catalog, plus the user's own dishes from this browser.
 * If the API can't be reached (offline, or a static-only host like GitHub Pages),
 * it falls back to the copy of data/*.json bundled with the app, so the planner
 * always works. Keep the returned shape: { recipes, sides, vocabulary }.
 */

import { buildCustomRecipe, buildVocabulary } from '@thali/engine';
import type { Recipe, Side } from '@thali/engine';
import { loadCustomDishes } from './customDishes.ts';

export interface Library {
  recipes: Recipe[];
  sides: Side[];
  vocabulary: string[];
  /** Where the catalog came from, for diagnostics. */
  source: 'api' | 'bundled';
}

/** API origin. Empty means same origin (Render serves app and API together; Vite proxies /api in dev). */
const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');
const TIMEOUT_MS = 8000;

interface CatalogResponse { version: string; recipes: Recipe[]; sides: Side[] }

async function fromApi(): Promise<CatalogResponse> {
  // The browser's HTTP cache revalidates with the ETag, so repeat visits get a 304.
  const res = await fetch(`${API}/api/v1/catalog`, { signal: AbortSignal.timeout(TIMEOUT_MS) });
  if (!res.ok) throw new Error(`catalog: HTTP ${res.status}`);
  const body = (await res.json()) as CatalogResponse;
  if (!Array.isArray(body.recipes) || !body.recipes.length || !Array.isArray(body.sides)) throw new Error('catalog: bad response');
  return body;
}

async function bundled(): Promise<CatalogResponse> {
  // Loaded on demand, so it costs nothing when the API answers.
  const [{ default: recipes }, { default: sides }] = await Promise.all([
    import('../../../../data/recipes.json'),
    import('../../../../data/sides.json')
  ]);
  return { version: 'bundled', recipes: recipes as Recipe[], sides: sides as Side[] };
}

export async function loadLibrary(): Promise<Library> {
  let source: Library['source'] = 'api';
  let catalog: CatalogResponse;
  try {
    catalog = await fromApi();
  } catch {
    source = 'bundled';
    catalog = await bundled();
  }
  const vocabulary = buildVocabulary(catalog.recipes, catalog.sides);
  const custom = loadCustomDishes().map((m) => buildCustomRecipe(m, vocabulary));
  return { recipes: [...catalog.recipes, ...custom], sides: catalog.sides, vocabulary, source };
}
