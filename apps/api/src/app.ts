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
import { authRoutes } from './routes/auth.ts';
import { meRoutes } from './routes/me.ts';
import { AUTH_BASE_PATH, createAuth } from './auth.ts';
import type { Auth } from './auth.ts';
import { createMailer } from './mailer.ts';
import type { SendCode } from './mailer.ts';

declare module 'fastify' {
  interface FastifyInstance {
    /** Better Auth instance, e.g. for app.auth.api calls in tests and routes. */
    auth: Auth;
  }
}

export interface AppOptions {
  /** Replaces the email sender (tests capture codes with it). */
  sendCode?: SendCode;
}

export async function buildApp(database: Database, env: Env, { sendCode }: AppOptions = {}): Promise<FastifyInstance> {
  const app = Fastify({
    logger: env.nodeEnv === 'test' ? false : {
      level: env.nodeEnv === 'production' ? 'info' : 'debug',
      // Never log cookies or auth headers.
      redact: ['req.headers.cookie', 'req.headers.authorization']
    },
    // Trust only the hops we know (Render's proxy), so req.ip is the real client and a
    // client-sent X-Forwarded-For can't dodge rate limits.
    trustProxy: env.trustProxyHops ? (_addr: string, hop: number) => hop < env.trustProxyHops : false,
    bodyLimit: 64 * 1024
  });

  app.addHook('onSend', async (_req, reply) => {
    reply.header('X-Content-Type-Options', 'nosniff');
    reply.header('Referrer-Policy', 'strict-origin-when-cross-origin');
  });

  const auth = createAuth(database, env, sendCode ?? createMailer(env, app.log), app.log);
  app.decorate('auth', auth);

  await app.register(healthRoutes, { prefix: '/api', database });
  await app.register(catalogRoutes, { prefix: '/api/v1', database });
  await app.register(authRoutes, { prefix: AUTH_BASE_PATH, auth, env });
  await app.register(meRoutes, { prefix: '/api/v1', auth, env });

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
