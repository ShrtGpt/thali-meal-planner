/**
 * server.ts
 * Entry point: reads config, connects to Mongo, makes sure the catalog matches
 * data/*.json, and starts listening. Shuts down cleanly on SIGTERM (Render deploys).
 */

import { loadEnv } from './env.ts';
import { connect, ensureIndexes } from './db.ts';
import { buildApp } from './app.ts';
import { readCatalogFiles, seedCatalog } from './catalog.ts';


const env = loadEnv();
const database = await connect(env.mongoUri, env.mongoDb);
await ensureIndexes(database);

// Keeps the catalog in step with the repo on every deploy; a no-op when unchanged.
const { recipes, sides } = await readCatalogFiles();
const seeded = await seedCatalog(database, recipes, sides);

const app = await buildApp(database, env);
app.log.info({ catalog: seeded.version, changed: seeded.changed }, 'catalog ready');

const shutdown = async (signal: string) => {
  app.log.info(`${signal}: shutting down`);
  await app.close();
  await database.close();
  process.exit(0);
};
process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

await app.listen({ port: env.port, host: env.host });
