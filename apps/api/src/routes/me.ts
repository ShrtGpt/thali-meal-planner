import type { FastifyPluginAsync } from 'fastify';
import type { Auth } from '../auth.ts';
import type { Env } from '../env.ts';
import { getUser } from '../session.ts';

export const meRoutes: FastifyPluginAsync<{ auth: Auth; env: Env }> = async (app, { auth, env }) => {
  /** Which sign-in methods the login page should offer. */
  app.get('/config', async (_req, reply) => {
    reply.header('Cache-Control', 'no-cache');
    return { auth: { email: true, google: Boolean(env.google) } };
  });

  /** The signed-in user, or { user: null }. Not a 401: being a guest is normal, not an error. */
  app.get('/me', async (req, reply) => {
    reply.header('Cache-Control', 'no-store');
    return { user: await getUser(auth, req) };
  });
};
