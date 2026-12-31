/**
 * session.ts
 * Reads the signed-in user from the session cookie. Routes that need a user call
 * requireUser(); it replies 401 itself when nobody is signed in.
 */

import { fromNodeHeaders } from 'better-auth/node';
import type { FastifyReply, FastifyRequest } from 'fastify';
import type { Auth } from './auth.ts';

export interface SessionUser {
  /** Our app-wide id, e.g. "MP_8f3kq2x9t7ab". */
  userId: string;
  email: string;
  name: string;
  image: string | null;
  emailVerified: boolean;
}

export async function getUser(auth: Auth, req: FastifyRequest): Promise<SessionUser | null> {
  const session = await auth.api.getSession({ headers: fromNodeHeaders(req.headers) });
  const u = session?.user as (typeof session extends null ? never : NonNullable<typeof session>['user'] & { userId?: string }) | undefined;
  if (!u || typeof u.userId !== 'string') return null;
  return { userId: u.userId, email: u.email, name: u.name, image: u.image ?? null, emailVerified: u.emailVerified };
}

export async function requireUser(auth: Auth, req: FastifyRequest, reply: FastifyReply): Promise<SessionUser | null> {
  const user = await getUser(auth, req);
  if (!user) {
    reply.code(401).header('Cache-Control', 'no-store').send({ error: 'unauthorized', message: 'Sign in first.' });
    return null;
  }
  return user;
}
