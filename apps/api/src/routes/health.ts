import type { FastifyPluginAsync } from 'fastify';
import type { Database } from '../db.ts';

/** Liveness and database check, for Render's health check and uptime monitors. */
export const healthRoutes: FastifyPluginAsync<{ database: Database }> = async (app, { database }) => {
  app.get('/health', async (_req, reply) => {
    try {
      await database.db.command({ ping: 1 });
      return { ok: true, db: 'up' };
    } catch {
      return reply.code(503).send({ ok: false, db: 'down' });
    }
  });
};
