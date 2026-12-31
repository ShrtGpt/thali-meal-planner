import type { FastifyPluginAsync, FastifyRequest } from 'fastify';
import type { Auth } from '../auth.ts';
import type { Env } from '../env.ts';

/**
 * Hands /api/auth/* to Better Auth, which speaks web Request/Response.
 * The URL is built from APP_URL (not the Host header) so callbacks and cookie checks
 * always see the public origin, also behind Render's proxy and Vite's dev proxy.
 */
export const authRoutes: FastifyPluginAsync<{ auth: Auth; env: Env }> = async (app, { auth, env }) => {
  const toRequest = (req: FastifyRequest): Request => {
    const headers = new Headers();
    for (const [k, v] of Object.entries(req.headers)) {
      if (v === undefined || k === 'x-thali-client-ip') continue;
      headers.set(k, Array.isArray(v) ? v.join(', ') : String(v));
    }
    // The client IP for rate limits, from the connection (Fastify applies trustProxy).
    headers.set('x-thali-client-ip', req.ip);
    const hasBody = req.method !== 'GET' && req.method !== 'HEAD' && req.body !== undefined;
    return new Request(new URL(req.url, env.appUrl), {
      method: req.method,
      headers,
      body: hasBody ? (typeof req.body === 'string' ? req.body : JSON.stringify(req.body)) : undefined
    });
  };

  app.route({
    method: ['GET', 'POST'],
    url: '/*',
    async handler(req, reply) {
      const res = await auth.handler(toRequest(req));
      reply.code(res.status);
      res.headers.forEach((value, key) => { if (key !== 'set-cookie') reply.header(key, value); });
      const cookies = res.headers.getSetCookie();
      if (cookies.length) reply.header('set-cookie', cookies);
      reply.header('Cache-Control', 'no-store');
      return reply.send(res.body ? Buffer.from(await res.arrayBuffer()) : null);
    }
  });
};
