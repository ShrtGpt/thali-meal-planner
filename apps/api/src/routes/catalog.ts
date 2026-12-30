import type { FastifyPluginAsync } from 'fastify';
import type { Database } from '../db.ts';
import { loadCatalog } from '../catalog.ts';
import type { Catalog } from '../catalog.ts';

/**
 * GET /api/v1/catalog: every recipe and side in one response.
 * The catalog is small (~200 KB) and changes only when seeded, so it is cached in
 * memory per version and sent with an ETag: a client that has it gets a 304.
 */
export const catalogRoutes: FastifyPluginAsync<{ database: Database }> = async (app, { database }) => {
  let cached: { body: string; etag: string; version: string } | null = null;

  async function current(): Promise<typeof cached> {
    const meta = await database.col.meta.findOne({ _id: 'catalog' }, { projection: { version: 1 } });
    if (!meta) return null;
    if (cached?.version !== meta.version) {
      const catalog = (await loadCatalog(database)) as Catalog;
      cached = { body: JSON.stringify(catalog), etag: `"${catalog.version}"`, version: catalog.version };
    }
    return cached;
  }

  app.get('/catalog', async (req, reply) => {
    const c = await current();
    if (!c) return reply.code(503).send({ error: 'catalog_empty', message: 'The catalog has not been seeded. Run npm run seed.' });
    reply.header('ETag', c.etag).header('Cache-Control', 'public, max-age=300, must-revalidate');
    if (req.headers['if-none-match'] === c.etag) return reply.code(304).send();
    return reply.type('application/json; charset=utf-8').send(c.body);
  });
};
