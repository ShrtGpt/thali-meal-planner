/**
 * Seeds the recipes and sides collections from data/*.json.
 *   npm run seed            only writes when the catalog changed
 *   npm run seed -- --force rewrites everything
 */

import { loadEnv } from '../src/env.ts';
import { connect, ensureIndexes } from '../src/db.ts';
import { readCatalogFiles, seedCatalog } from '../src/catalog.ts';

const env = loadEnv();
const database = await connect(env.mongoUri, env.mongoDb);
try {
  await ensureIndexes(database);
  const { recipes, sides } = await readCatalogFiles();
  const result = await seedCatalog(database, recipes, sides, { force: process.argv.includes('--force') });
  console.log(result.changed
    ? `Seeded ${env.mongoDb}: ${recipes.length} recipes, ${sides.length} sides (version ${result.version}).`
    : `Catalog already up to date (version ${result.version}).`);
} finally {
  await database.close();
}
