/**
 * env.ts
 * Reads and checks configuration once at startup. Values come from the process
 * environment; in development `node --env-file-if-exists=.env` loads apps/api/.env.
 * Production refuses to start without the secrets it needs, instead of running insecurely.
 */

export interface SmtpConfig {
  host: string;
  port: number;
  user: string;
  pass: string;
  from: string;
}

export interface Env {
  nodeEnv: 'development' | 'production' | 'test';
  port: number;
  host: string;
  mongoUri: string;
  mongoDb: string;
  /** Proxy hops in front of the app whose X-Forwarded-For entries are trusted (Render: 1). */
  trustProxyHops: number;
  /** Built web app to serve at "/" (production: one service serves app and API). Empty = API only. */
  webDist: string;
  /** The origin users open, e.g. https://thali-xxxx.onrender.com. Login cookies and OAuth callbacks use it. */
  appUrl: string;
  /** Signs session cookies. At least 32 characters; keep it secret. */
  authSecret: string;
  google: { clientId: string; clientSecret: string } | null;
  /** null in development: sign-in codes are printed to the console instead. */
  smtp: SmtpConfig | null;
}

const DEV_SECRET = 'dev-only-secret-not-for-production-use-0000';

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const nodeEnv = (source.NODE_ENV ?? 'development') as Env['nodeEnv'];
  if (!['development', 'production', 'test'].includes(nodeEnv)) throw new Error(`NODE_ENV must be development, production or test, got "${nodeEnv}"`);
  const prod = nodeEnv === 'production';

  const port = Number(source.PORT ?? 8787);
  if (!Number.isInteger(port) || port <= 0) throw new Error(`PORT must be a positive integer, got "${source.PORT}"`);

  const mongoUri = source.MONGODB_URI ?? (prod ? '' : 'mongodb://127.0.0.1:27017');
  if (!/^mongodb(\+srv)?:\/\//.test(mongoUri)) throw new Error('MONGODB_URI must be set to a mongodb:// or mongodb+srv:// URL');

  const trustProxyHops = Number(source.TRUST_PROXY_HOPS ?? (prod ? 1 : 0));
  if (!Number.isInteger(trustProxyHops) || trustProxyHops < 0) throw new Error('TRUST_PROXY_HOPS must be 0 or more');

  const appUrl = (source.APP_URL ?? (prod ? '' : 'http://localhost:8766')).replace(/\/$/, '');
  let parsed: URL;
  try { parsed = new URL(appUrl); } catch { throw new Error('APP_URL must be set to the site origin, e.g. https://thali-xxxx.onrender.com'); }
  if (prod && parsed.protocol !== 'https:') throw new Error('APP_URL must use https in production');

  const authSecret = source.BETTER_AUTH_SECRET ?? (prod ? '' : DEV_SECRET);
  if (authSecret.length < 32) throw new Error('BETTER_AUTH_SECRET must be at least 32 characters (generate one with: openssl rand -base64 32)');
  if (prod && authSecret === DEV_SECRET) throw new Error('BETTER_AUTH_SECRET must not be the development secret');

  const gId = source.GOOGLE_CLIENT_ID ?? '';
  const gSecret = source.GOOGLE_CLIENT_SECRET ?? '';
  if (Boolean(gId) !== Boolean(gSecret)) throw new Error('Set both GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET, or neither');

  let smtp: SmtpConfig | null = null;
  if (source.SMTP_HOST) {
    const smtpPort = Number(source.SMTP_PORT ?? 587);
    if (!source.SMTP_USER || !source.SMTP_PASS) throw new Error('SMTP_HOST is set: also set SMTP_USER and SMTP_PASS');
    smtp = { host: source.SMTP_HOST, port: smtpPort, user: source.SMTP_USER, pass: source.SMTP_PASS, from: source.MAIL_FROM ?? `Thali <${source.SMTP_USER}>` };
  } else if (prod) {
    throw new Error('SMTP_HOST, SMTP_USER and SMTP_PASS must be set in production, or nobody can receive a sign-in code');
  }

  return {
    nodeEnv,
    port,
    // Render and other hosts need 0.0.0.0; locally stay on loopback.
    host: source.HOST ?? (prod ? '0.0.0.0' : '127.0.0.1'),
    mongoUri,
    mongoDb: source.MONGODB_DB ?? 'thali',
    webDist: source.WEB_DIST ?? '',
    trustProxyHops,
    appUrl,
    authSecret,
    google: gId ? { clientId: gId, clientSecret: gSecret } : null,
    smtp
  };
}
