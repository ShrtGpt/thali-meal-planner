/**
 * db.ts
 * MongoDB connection, typed collections and indexes. Every other module gets
 * collections from here, so names and indexes live in one place.
 */

import { MongoClient } from 'mongodb';
import type { Db, Collection } from 'mongodb';
import type { Recipe, Side } from '@thali/engine';

/** Catalog documents use the recipe or side id as _id, so seeding is an idempotent upsert. */
export type RecipeDoc = Omit<Recipe, 'id'> & { _id: string; updatedAt: Date };
export type SideDoc = Omit<Side, 'id'> & { _id: string; updatedAt: Date };

/** One document per kind of metadata, e.g. { _id: 'catalog', version, counts }. */
export interface MetaDoc {
  _id: string;
  version: string;
  counts: Record<string, number>;
  updatedAt: Date;
}

export interface Collections {
  recipes: Collection<RecipeDoc>;
  sides: Collection<SideDoc>;
  meta: Collection<MetaDoc>;
}

export interface Database {
  client: MongoClient;
  db: Db;
  col: Collections;
  close(): Promise<void>;
}

export async function connect(uri: string, dbName: string): Promise<Database> {
  const client = new MongoClient(uri, {
    serverSelectionTimeoutMS: 5000,
    appName: 'thali-api'
  });
  await client.connect();
  const db = client.db(dbName);
  const col: Collections = {
    recipes: db.collection<RecipeDoc>('recipes'),
    sides: db.collection<SideDoc>('sides'),
    meta: db.collection<MetaDoc>('meta')
  };
  return { client, db, col, close: () => client.close() };
}

/** Creates indexes if missing. Safe to run on every start. */
export async function ensureIndexes({ db, col }: Database): Promise<void> {
  await Promise.all([
    col.recipes.createIndex({ mealType: 1, diet: 1 }),
    col.sides.createIndex({ mealType: 1, diet: 1 }),
    // Better Auth's user collection: our app-wide id must be unique.
    db.collection('user').createIndex({ userId: 1 }, { unique: true, sparse: true }),
    db.collection('user').createIndex({ email: 1 }, { unique: true }),
    db.collection('session').createIndex({ token: 1 }, { unique: true }),
    db.collection('session').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }),
    db.collection('verification').createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 })
  ]);
}
