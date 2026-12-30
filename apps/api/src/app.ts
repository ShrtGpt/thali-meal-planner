/**
 * app.ts
 * Builds the Fastify app. Kept separate from server.ts so tests can create an app
 * against a test database and call it with app.inject(), without opening a port.
 *
 * Routes live under /api. When `webDist` is set, the built web app is served from
 * "/" too, so the frontend and API share one origin (needed later for login cookies).
 */

import Fastify from 'fastify';
import type { FastifyInstance } from 'fastify';
import fastifyStatic from '@fastify/static';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { Database } from './db.ts';
import type { Env } from './env.ts';
import { healthRoutes } from './routes/health.ts';
import { catalogRoutes } from './routes/catalog.ts';

export async function buildApp(database: Database, env: Pick<Env, 'nodeEnv' | 'webDist'>): Promise<FastifyInstance> {
  const app = Fastify({
    logger: env.nodeEnv === 'test' ? false : {
      level: env.nodeEnv === 'production' ? 'info' : 'debug',
      // Never log cookies or auth headers.
      redact: ['req.headers.cookie', 'req.headers.authorization']
    },
    trustProxy: env.nodeEnv === 'production', // Render sits behind a proxy
    bodyLimit: 64 * 1024
  });

  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  });

  await app.register(healthRoutes, { prefix: '/api', database });
  await app.register(catalogRoutes, { prefix: '/api/v1', database });

  if (env.webDist) {
    // Relative paths are taken from the repo root, so WEB_DIST=apps/web/dist works from any cwd.
    const root = resolve(fileURLToPath(new URL('../../../', import.meta.url)), env.webDist);
    if (!existsSync(resolve(root, 'index.html'))) throw new Error(`WEB_DIST has no index.html: ${root}`);
    await app.register(fastifyStatic, {
      root,
      // Hashed assets never change; pages must be revalidated so a deploy shows up at once.
      setHeaders(res, path) {
        res.header('Cache-Control', /[\\/]assets[\\/]/.test(path) ? 'public, max-age=31536000, immutable' : 'no-cache');
      }
    });
  }

  app.setNotFoundHandler((req, reply) => {
    reply.code(404).send({ error: 'not_found', message: `No route for ${req.method} ${req.url}` });
  });

  return app;
}
