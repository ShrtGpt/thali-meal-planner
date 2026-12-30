/**
 * catalog.ts
 * The recipe and side catalog: loading it from data/*.json for seeding, writing it to
 * Mongo, and reading it back for the API. The version is a hash of the content, so
 * clients and caches can tell when anything changed.
 */

import { createHash } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import type { Recipe, Side } from '@thali/engine';
import type { Collection, Filter, WithoutId } from 'mongodb';
import type { Database, RecipeDoc, SideDoc } from './db.ts';

export interface Catalog {
  version: string;
  recipes: Recipe[];
  sides: Side[];
}

const DATA_DIR = new URL('../../../data/', import.meta.url);

export function catalogVersion(recipes: readonly Recipe[], sides: readonly Side[]): string {
  return createHash('sha256').update(JSON.stringify({ recipes, sides })).digest('hex').slice(0, 16);
}

/** Reads the catalog files in the repo and checks every entry has a unique id. */
export async function readCatalogFiles(dir: URL = DATA_DIR): Promise<{ recipes: Recipe[]; sides: Side[] }> {
  const [recipes, sides] = await Promise.all([
    readFile(new URL('recipes.json', dir), 'utf8').then((t) => JSON.parse(t) as Recipe[]),
    readFile(new URL('sides.json', dir), 'utf8').then((t) => JSON.parse(t) as Side[])
  ]);
  for (const [name, list] of [['recipes', recipes], ['sides', sides]] as const) {
    if (!Array.isArray(list) || !list.length) throw new Error(`${name}.json is empty or not a list`);
    const ids = new Set<string>();
    for (const x of list) {
      if (typeof x.id !== 'string' || !x.id) throw new Error(`${name}.json: entry without an id`);
      if (ids.has(x.id)) throw new Error(`${name}.json: duplicate id ${x.id}`);
      ids.add(x.id);
    }
  }
  return { recipes, sides };
}

/**
 * Makes the database match the files: replaces every entry and deletes entries that
 * are no longer in the files. Skips all writes when the version is unchanged, unless
 * `force` is set.
 */
export async function seedCatalog(database: Database, recipes: Recipe[], sides: Side[], { force = false } = {}) {
  const { col } = database;
  const version = catalogVersion(recipes, sides);
  const current = await col.meta.findOne({ _id: 'catalog' });
  if (!force && current?.version === version) return { version, changed: false };

  const now = new Date();
  const sync = async <D extends RecipeDoc | SideDoc>(c: Collection<D>, items: readonly { id: string }[]) => {
    const docs = items.map(({ id, ...rest }) => ({ _id: id, ...rest, updatedAt: now }) as unknown as D);
    await c.bulkWrite(
      docs.map((doc) => ({ replaceOne: { filter: { _id: doc._id } as Filter<D>, replacement: doc as WithoutId<D>, upsert: true } })),
      { ordered: false }
    );
    const del = await c.deleteMany({ _id: { $nin: docs.map((d) => d._id) } } as Filter<D>);
    return { written: docs.length, removed: del.deletedCount };
  };

  const [r, s] = await Promise.all([sync(col.recipes, recipes), sync(col.sides, sides)]);
  await col.meta.updateOne(
    { _id: 'catalog' },
    { $set: { version, counts: { recipes: recipes.length, sides: sides.length }, updatedAt: now } },
    { upsert: true }
  );
  return { version, changed: true, recipes: r, sides: s };
}

/** The whole catalog, in id order, ready to send. */
export async function loadCatalog({ col }: Database): Promise<Catalog | null> {
  const meta = await col.meta.findOne({ _id: 'catalog' });
  if (!meta) return null;
  const strip = <T extends { _id: string; updatedAt: Date }>({ _id, updatedAt: _, ...rest }: T) => ({ id: _id, ...rest });
  const [recipes, sides] = await Promise.all([
    col.recipes.find().sort({ _id: 1 }).toArray(),
    col.sides.find().sort({ _id: 1 }).toArray()
  ]);
  return {
    version: meta.version,
    recipes: recipes.map(strip) as Recipe[],
    sides: sides.map(strip) as Side[]
  };
}
