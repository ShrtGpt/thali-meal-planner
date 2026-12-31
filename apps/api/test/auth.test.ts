import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { MongoMemoryServer } from 'mongodb-memory-server';
import type { FastifyInstance, LightMyRequestResponse } from 'fastify';
import { connect, ensureIndexes } from '../src/db.ts';
import type { Database } from '../src/db.ts';
import { buildApp } from '../src/app.ts';
import { loadEnv } from '../src/env.ts';
import { USER_ID_PATTERN, newUserId } from '../src/auth.ts';

let mongo: MongoMemoryServer;
let database: Database;
let app: FastifyInstance;
const ORIGIN = 'http://localhost:8766';
const codes = new Map<string, string>();

before(async () => {
  mongo = await MongoMemoryServer.create();
  database = await connect(mongo.getUri(), 'thali_auth_test');
  await ensureIndexes(database);
  app = await buildApp(database, loadEnv({ NODE_ENV: 'test', MONGODB_URI: mongo.getUri() }), {
    sendCode: async (to, code) => { codes.set(to, code); }
  });
});

after(async () => {
  await app?.close();
  await database?.close();
  await mongo?.stop();
});

const post = (url: string, payload: object, { origin = ORIGIN, cookie = '', ip = '10.0.0.1' } = {}) =>
  app.inject({ method: 'POST', url, payload, remoteAddress: ip, headers: { origin, ...(cookie ? { cookie } : {}) } });

/** "name=value" pairs from Set-Cookie, ready to send back. */
const cookieOf = (res: LightMyRequestResponse) => {
  const raw = res.headers['set-cookie'];
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  return list.map((c) => c.split(';')[0]).join('; ');
};

async function signIn(email: string, ip = '10.0.0.1') {
  const sent = await post('/api/auth/email-otp/send-verification-otp', { email, type: 'sign-in' }, { ip });
  assert.equal(sent.statusCode, 200, sent.body);
  await new Promise((r) => setTimeout(r, 20)); // the code is sent without awaiting
  const otp = codes.get(email);
  assert.match(otp ?? '', /^\d{6}$/);
  const res = await post('/api/auth/sign-in/email-otp', { email, otp }, { ip });
  assert.equal(res.statusCode, 200, res.body);
  return res;
}

test('MP_ ids look right and differ', () => {
  const ids = new Set(Array.from({ length: 2000 }, newUserId));
  assert.equal(ids.size, 2000);
  for (const id of ids) assert.match(id, USER_ID_PATTERN);
});

test('config offers email, and Google only when configured', async () => {
  const res = await app.inject('/api/v1/config');
  assert.deepEqual(res.json(), { auth: { email: true, google: false } });
});

test('/me says nobody is signed in, without an error status', async () => {
  const res = await app.inject('/api/v1/me');
  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.json(), { user: null });
  assert.equal(res.headers['cache-control'], 'no-store');
});

test('email code sign-in sets a secure session cookie and gives an MP_ id', async () => {
  const res = await signIn('asha@example.com');
  const raw = ([] as string[]).concat(res.headers['set-cookie'] ?? []).join('\n');
  assert.match(raw, /thali\.session_token=/);
  assert.match(raw, /HttpOnly/i);
  assert.match(raw, /SameSite=Lax/i);
  assert.equal(res.headers['cache-control'], 'no-store');

  const me = await app.inject({ url: '/api/v1/me', headers: { cookie: cookieOf(res) } });
  assert.equal(me.statusCode, 200);
  const { user } = me.json();
  assert.match(user.userId, USER_ID_PATTERN);
  assert.equal(user.email, 'asha@example.com');
  assert.equal(user.emailVerified, true);

  const doc = await database.db.collection('user').findOne({ email: 'asha@example.com' });
  assert.equal(doc?.userId, user.userId);
  assert.equal(await database.db.collection('verification').countDocuments({ value: codes.get('asha@example.com') }), 0, 'codes are stored hashed and removed after use');
});

test('signing in again keeps the same account and MP_ id', async () => {
  const a = await app.inject({ url: '/api/v1/me', headers: { cookie: cookieOf(await signIn('ravi@example.com', '10.0.0.2')) } });
  const b = await app.inject({ url: '/api/v1/me', headers: { cookie: cookieOf(await signIn('ravi@example.com', '10.0.0.2')) } });
  assert.equal(a.json().user.userId, b.json().user.userId);
  assert.equal(await database.db.collection('user').countDocuments({ email: 'ravi@example.com' }), 1);
});

test('a wrong code is refused and sets no session', async () => {
  const email = 'meera@example.com';
  await post('/api/auth/email-otp/send-verification-otp', { email, type: 'sign-in' }, { ip: '10.0.0.3' });
  await new Promise((r) => setTimeout(r, 20));
  const wrong = codes.get(email) === '000000' ? '111111' : '000000';
  const res = await post('/api/auth/sign-in/email-otp', { email, otp: wrong }, { ip: '10.0.0.3' });
  assert.ok(res.statusCode >= 400, `got ${res.statusCode}`);
  assert.equal(cookieOf(res), '');
});

test('requests from another site are refused', async () => {
  const res = await post('/api/auth/email-otp/send-verification-otp', { email: 'x@example.com', type: 'sign-in' }, { origin: 'https://evil.example', ip: '10.0.0.4' });
  assert.equal(res.statusCode, 403);
});

test('sign-out ends the session', async () => {
  const cookie = cookieOf(await signIn('neel@example.com', '10.0.0.5'));
  const out = await post('/api/auth/sign-out', {}, { cookie, ip: '10.0.0.5' });
  assert.equal(out.statusCode, 200, out.body);
  const me = await app.inject({ url: '/api/v1/me', headers: { cookie } });
  assert.equal(me.json().user, null);
});

test('sending codes is rate limited per client', async () => {
  const statuses: number[] = [];
  for (let i = 0; i < 7; i++) {
    const res = await post('/api/auth/email-otp/send-verification-otp', { email: `spam${i}@example.com`, type: 'sign-in' }, { ip: '10.9.9.9' });
    statuses.push(res.statusCode);
  }
  assert.deepEqual(statuses.slice(0, 5), [200, 200, 200, 200, 200]);
  assert.equal(statuses[5], 429);
  // A different client is not affected.
  const other = await post('/api/auth/email-otp/send-verification-otp', { email: 'ok@example.com', type: 'sign-in' }, { ip: '10.9.9.10' });
  assert.equal(other.statusCode, 200);
});

test('behind one proxy, the IP the proxy adds is used, not one the client adds', async () => {
  const proxied = await buildApp(database, loadEnv({ NODE_ENV: 'test', MONGODB_URI: mongo.getUri(), TRUST_PROXY_HOPS: '1' }), { sendCode: async () => {} });
  const send = (xff: string) => proxied.inject({
    method: 'POST', url: '/api/auth/email-otp/send-verification-otp', remoteAddress: '10.0.0.254',
    headers: { origin: ORIGIN, 'x-forwarded-for': xff }, payload: { email: 'p@example.com', type: 'sign-in' }
  });
  // The client varies the first entry each time; the proxy always appends the real address last.
  const statuses = [];
  for (let i = 0; i < 6; i++) statuses.push((await send(`9.9.9.${i}, 203.0.113.7`)).statusCode);
  assert.equal(statuses[5], 429);
  await proxied.close();
});

test('a client cannot pick its own IP for rate limiting', async () => {
  for (let i = 0; i < 5; i++) await post('/api/auth/email-otp/send-verification-otp', { email: `s${i}@example.com`, type: 'sign-in' }, { ip: '10.8.8.8' });
  const spoofed = await app.inject({
    method: 'POST', url: '/api/auth/email-otp/send-verification-otp', remoteAddress: '10.8.8.8',
    headers: { origin: ORIGIN, 'x-thali-client-ip': '1.2.3.4', 'x-forwarded-for': '1.2.3.4' },
    payload: { email: 'spoof@example.com', type: 'sign-in' }
  });
  assert.equal(spoofed.statusCode, 429);
});
