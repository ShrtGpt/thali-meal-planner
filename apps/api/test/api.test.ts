import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import { connect, ensureIndexes } from '../src/db.ts';
import type { Database } from '../src/db.ts';
import { buildApp } from '../src/app.ts';
import { readCatalogFiles, seedCatalog, loadCatalog } from '../src/catalog.ts';
import { loadEnv } from '../src/env.ts';
import type { FastifyInstance } from 'fastify';

let mongo: MongoMemoryServer;
let database: Database;
let app: FastifyInstance;
const files = await readCatalogFiles();

before(async () => {
  mongo = await MongoMemoryServer.create();
  database = await connect(mongo.getUri(), 'thali_test');
  await ensureIndexes(database);
  app = await buildApp(database, loadEnv({ NODE_ENV: 'test', MONGODB_URI: mongo.getUri() }));
});

after(async () => {
  await app?.close();
  await database?.close();
  await mongo?.stop();
});

test('catalog is 503 before seeding', async () => {
  const res = await app.inject('/api/v1/catalog');
  assert.equal(res.statusCode, 503);
  assert.equal(res.json().error, 'catalog_empty');
});

test('seed writes the files, then is a no-op until they change', async () => {
  const first = await seedCatalog(database, files.recipes, files.sides);
  assert.equal(first.changed, true);
  assert.equal(await database.col.recipes.countDocuments(), files.recipes.length);
  assert.equal(await database.col.sides.countDocuments(), files.sides.length);
  const again = await seedCatalog(database, files.recipes, files.sides);
  assert.equal(again.changed, false);
  assert.equal(again.version, first.version);

  // Removing an entry from the files removes it from the database.
  const fewer = files.recipes.slice(1);
  const third = await seedCatalog(database, fewer, files.sides);
  assert.equal(third.changed, true);
  assert.notEqual(third.version, first.version);
  assert.equal(await database.col.recipes.countDocuments(), fewer.length);
  await seedCatalog(database, files.recipes, files.sides);
});

test('catalog round-trips exactly (same recipes as data/*.json)', async () => {
  const catalog = await loadCatalog(database);
  assert.ok(catalog);
  const byId = <T extends { id: string }>(l: T[]) => [...l].sort((a, b) => a.id.localeCompare(b.id));
  assert.deepEqual(byId(catalog.recipes), byId(files.recipes));
  assert.deepEqual(byId(catalog.sides), byId(files.sides));
});

test('GET /api/v1/catalog sends the catalog with an ETag and honours If-None-Match', async () => {
  const res = await app.inject('/api/v1/catalog');
  assert.equal(res.statusCode, 200);
  const body = res.json();
  assert.equal(body.recipes.length, files.recipes.length);
  assert.equal(body.sides.length, files.sides.length);
  assert.ok(!('_id' in body.recipes[0]) && !('updatedAt' in body.recipes[0]));
  const etag = res.headers.etag as string;
  assert.equal(etag, `"${body.version}"`);
  assert.equal(res.headers['x-content-type-options'], 'nosniff');

  const cached = await app.inject({ url: '/api/v1/catalog', headers: { 'if-none-match': etag } });
  assert.equal(cached.statusCode, 304);
  assert.equal(cached.body, '');
});

test('health reports the database', async () => {
  const res = await app.inject('/api/health');
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { ok: true, db: 'up' });
});

test('unknown routes are JSON 404s', async () => {
  const res = await app.inject('/api/v1/nope');
  assert.equal(res.statusCode, 404);
  assert.equal(res.json().error, 'not_found');
});

test('env: production needs its secrets; bad values are rejected', () => {
  const prod = {
    NODE_ENV: 'production', MONGODB_URI: 'mongodb+srv://x.example.net', APP_URL: 'https://thali.example.com',
    BETTER_AUTH_SECRET: 'x'.repeat(40), SMTP_HOST: 'smtp.example.com', SMTP_USER: 'u', SMTP_PASS: 'p'
  };
  assert.equal(loadEnv(prod).host, '0.0.0.0');
  assert.equal(loadEnv(prod).trustProxyHops, 1);
  assert.throws(() => loadEnv({ ...prod, TRUST_PROXY_HOPS: '-1' }), /TRUST_PROXY_HOPS/);
  assert.throws(() => loadEnv({ ...prod, MONGODB_URI: undefined }), /MONGODB_URI/);
  assert.throws(() => loadEnv({ ...prod, APP_URL: undefined }), /APP_URL/);
  assert.throws(() => loadEnv({ ...prod, APP_URL: 'http://thali.example.com' }), /https/);
  assert.throws(() => loadEnv({ ...prod, BETTER_AUTH_SECRET: undefined }), /BETTER_AUTH_SECRET/);
  assert.throws(() => loadEnv({ ...prod, BETTER_AUTH_SECRET: 'short' }), /BETTER_AUTH_SECRET/);
  assert.throws(() => loadEnv({ ...prod, SMTP_HOST: undefined }), /SMTP/);
  assert.throws(() => loadEnv({ ...prod, GOOGLE_CLIENT_ID: 'id-only' }), /GOOGLE/);
  assert.ok(loadEnv({ ...prod, GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 's' }).google);
  assert.throws(() => loadEnv({ PORT: 'abc' }), /PORT/);
  assert.throws(() => loadEnv({ NODE_ENV: 'staging' }), /NODE_ENV/);
  const dev = loadEnv({});
  assert.equal(dev.host, '127.0.0.1');
  assert.equal(dev.mongoDb, 'thali');
  assert.equal(dev.smtp, null);
  assert.equal(dev.appUrl, 'http://localhost:8766');
});
