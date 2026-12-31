/**
 * mailer.ts
 * Sends the sign-in code. With SMTP settings it uses nodemailer (Gmail with an app
 * password, Brevo, Resend SMTP…). Without them, in development only, it prints the
 * code to the server log so you can sign in locally.
 */

import nodemailer from 'nodemailer';
import type { FastifyBaseLogger } from 'fastify';
import type { Env } from './env.ts';

export type SendCode = (to: string, code: string) => Promise<void>;

const text = (code: string) =>
  `Your Thali sign-in code is ${code}\n\nIt expires in 5 minutes. If you didn't ask for it, you can ignore this email.`;

const html = (code: string) => `<div style="font-family:system-ui,sans-serif;max-width:420px;margin:auto;padding:24px;color:#16181d">
  <p style="margin:0 0 8px">Your Thali sign-in code:</p>
  <p style="font-size:32px;font-weight:700;letter-spacing:8px;margin:0 0 16px">${code}</p>
  <p style="margin:0;color:#6b7280;font-size:14px">It expires in 5 minutes. If you didn't ask for it, you can ignore this email.</p>
</div>`;

export function createMailer(env: Pick<Env, 'smtp' | 'nodeEnv'>, log: FastifyBaseLogger): SendCode {
  if (!env.smtp) {
    if (env.nodeEnv === 'production') throw new Error('SMTP is required in production');
    return async (to, code) => {
      log.warn({ to }, `DEV ONLY, no SMTP configured. Sign-in code for ${to}: ${code}`);
    };
  }
  const { host, port, user, pass, from } = env.smtp;
  const transport = nodemailer.createTransport({ host, port, secure: port === 465, auth: { user, pass } });
  return async (to, code) => {
    await transport.sendMail({ from, to, subject: `${code} is your Thali sign-in code`, text: text(code), html: html(code) });
  };
}
