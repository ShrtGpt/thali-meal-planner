/**
 * env.ts
 * Reads and checks configuration once at startup. Values come from the process
 * environment; in development `node --env-file-if-exists=.env` loads apps/api/.env.
 */

export interface Env {
  nodeEnv: 'development' | 'production' | 'test';
  port: number;
  host: string;
  mongoUri: string;
  mongoDb: string;
  /** Built web app to serve at "/" (production: one service serves app and API). Empty = API only. */
  webDist: string;
}

export function loadEnv(source: NodeJS.ProcessEnv = process.env): Env {
  const nodeEnv = (source.NODE_ENV ?? 'development') as Env['nodeEnv'];
  if (!['development', 'production', 'test'].includes(nodeEnv)) throw new Error(`NODE_ENV must be development, production or test, got "${nodeEnv}"`);

  const port = Number(source.PORT ?? 8787);
  if (!Number.isInteger(port) || port <= 0) throw new Error(`PORT must be a positive integer, got "${source.PORT}"`);

  const mongoUri = source.MONGODB_URI ?? (nodeEnv === 'production' ? '' : 'mongodb://127.0.0.1:27017');
  if (!/^mongodb(\+srv)?:\/\//.test(mongoUri)) throw new Error('MONGODB_URI must be set to a mongodb:// or mongodb+srv:// URL');

  return {
    nodeEnv,
    port,
    // Render and other hosts need 0.0.0.0; locally stay on loopback.
    host: source.HOST ?? (nodeEnv === 'production' ? '0.0.0.0' : '127.0.0.1'),
    mongoUri,
    mongoDb: source.MONGODB_DB ?? 'thali',
    webDist: source.WEB_DIST ?? ''
  };
}
