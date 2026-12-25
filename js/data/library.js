/**
 * library.js
 * The single place the app gets its recipe and side data from.
 * Today it reads the bundled JSON files. To move to a backend (REST, Supabase…),
 * change only this module and keep the returned shape: { recipes, sides }.
 */

const BASE = new URL('./', import.meta.url);

async function getJson(file) {
  const res = await fetch(new URL(file, BASE));
  if (!res.ok) throw new Error(`${file}: HTTP ${res.status}`);
  return res.json();
}

/** @returns {Promise<{recipes: object[], sides: object[]}>} */
export async function loadLibrary() {
  const [recipes, sides] = await Promise.all([getJson('recipes.json'), getJson('sides.json')]);
  return { recipes, sides };
}
