/**
 * auth/client.ts
 * Better Auth's client, for the /api/auth/* calls (send code, sign in, Google, sign out).
 * The session itself lives in an HttpOnly cookie the page never sees.
 * Import it lazily outside the sign-in page: it is most of the auth code's weight.
 */

import { createAuthClient } from 'better-auth/client';
import { emailOTPClient } from 'better-auth/client/plugins';

const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export const authClient = createAuthClient({
  baseURL: `${API || location.origin}/api/auth`,
  plugins: [emailOTPClient()]
});
