/**
 * auth.ts
 * Better Auth setup: email sign-in codes and (optional) Google, sessions in MongoDB
 * kept in an HttpOnly cookie. Every user gets an app-wide id like "MP_8f3kq2x9t7ab",
 * which our own collections use; Better Auth keeps its internal id for its own tables.
 */

import { randomInt } from 'node:crypto';
import { betterAuth } from 'better-auth';
import { mongodbAdapter } from 'better-auth/adapters/mongodb';
import { emailOTP } from 'better-auth/plugins';
import type { FastifyBaseLogger } from 'fastify';
import type { Database } from './db.ts';
import type { Env } from './env.ts';
import type { SendCode } from './mailer.ts';

const ID_ALPHABET = 'abcdefghijklmnopqrstuvwxyz0123456789';
const ID_LENGTH = 12;

/** "MP_" plus 12 random lowercase letters and digits (about 62 bits), from a secure RNG. */
export function newUserId(): string {
  let s = 'MP_';
  for (let i = 0; i < ID_LENGTH; i++) s += ID_ALPHABET[randomInt(ID_ALPHABET.length)];
  return s;
}
export const USER_ID_PATTERN = /^MP_[a-z0-9]{12}$/;

export const AUTH_BASE_PATH = '/api/auth';

export function createAuth(database: Database, env: Env, sendCode: SendCode, log: FastifyBaseLogger) {
  return betterAuth({
    appName: 'Thali',
    baseURL: env.appUrl,
    basePath: AUTH_BASE_PATH,
    secret: env.authSecret,
    trustedOrigins: [env.appUrl],
    // A standalone local mongod has no transactions; Atlas does, but we don't need them here.
    database: mongodbAdapter(database.db, { client: database.client, transaction: false }),
    user: {
      additionalFields: {
        userId: { type: 'string', required: false, input: false }
      }
    },
    session: {
      expiresIn: 60 * 60 * 24 * 30, // 30 days
      updateAge: 60 * 60 * 24 // refresh the expiry at most once a day
    },
    socialProviders: env.google ? {
      google: { clientId: env.google.clientId, clientSecret: env.google.clientSecret, prompt: 'select_account' }
    } : {},
    account: {
      // Signing in with Google using the same email joins the two methods into one account.
      accountLinking: { enabled: true, trustedProviders: ['google'] }
    },
    plugins: [
      emailOTP({
        otpLength: 6,
        expiresIn: 5 * 60,
        allowedAttempts: 5,
        storeOTP: 'hashed',
        async sendVerificationOTP({ email, otp }) {
          // Not awaited, so response time doesn't reveal anything about the address.
          sendCode(email, otp).catch((err: unknown) => log.error({ err }, 'sending sign-in code failed'));
        }
      })
    ],
    databaseHooks: {
      user: {
        create: {
          before: async (user) => ({ data: { ...user, userId: newUserId() } })
        }
      }
    },
    rateLimit: {
      enabled: env.nodeEnv !== 'development',
      storage: 'database',
      window: 60,
      max: 60,
      customRules: {
        '/email-otp/send-verification-otp': { window: 10 * 60, max: 5 },
        '/sign-in/email-otp': { window: 10 * 60, max: 10 }
      }
    },
    advanced: {
      cookiePrefix: 'thali',
      useSecureCookies: env.appUrl.startsWith('https://'),
      // Our auth route sets this header from the connection, overwriting any value the client sent.
      ipAddress: { ipAddressHeaders: ['x-thali-client-ip'] }
    },
    telemetry: { enabled: false }
  });
}

export type Auth = ReturnType<typeof createAuth>;
