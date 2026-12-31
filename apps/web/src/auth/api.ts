/**
 * auth/api.ts
 * Light, dependency-free calls every page makes: is there an API, who is signed in.
 * The Better Auth client (auth/client.ts) loads only on the sign-in page and on sign-out.
 */

const API = (import.meta.env.VITE_API_URL ?? '').replace(/\/$/, '');

export interface Account {
  userId: string;
  email: string;
  name: string;
  image: string | null;
}

export interface AuthConfig {
  email: boolean;
  google: boolean;
}

/** What the server supports, or null when there is no API (static hosting, offline). */
export async function getAuthConfig(): Promise<AuthConfig | null> {
  try {
    const res = await fetch(`${API}/api/v1/config`, { signal: AbortSignal.timeout(6000) });
    if (!res.ok) return null;
    const body: unknown = await res.json();
    const auth = (body as { auth?: AuthConfig }).auth;
    return auth && typeof auth.email === 'boolean' ? auth : null;
  } catch {
    return null;
  }
}

/** The signed-in account; null when signed out; undefined when the API can't be reached. */
export async function getAccount(): Promise<Account | null | undefined> {
  try {
    const res = await fetch(`${API}/api/v1/me`, { credentials: 'same-origin', signal: AbortSignal.timeout(6000) });
    if (!res.ok) return undefined;
    const { user } = (await res.json()) as { user: Account | null };
    return user ?? null;
  } catch {
    return undefined;
  }
}

/**
 * Where to go after signing in. Only same-site paths are accepted, so a link like
 * login.html?next=https://evil.example can't bounce people to another site.
 */
export function safeNext(raw: string | null, fallback = 'index.html'): string {
  if (!raw || !/^[a-z0-9][\w./-]*(\?[\w=&%.-]*)?(#[\w-]*)?$/i.test(raw) || raw.includes('..') || raw.includes('//')) return fallback;
  return raw;
}
