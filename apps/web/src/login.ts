/**
 * login.ts
 * Sign in with a 6-digit email code, or with Google when the server has it set up.
 * There is no password and no separate sign-up: the first code creates the account.
 */

import { authClient } from './auth/client.ts';
import { getAccount, getAuthConfig, safeNext } from './auth/api.ts';
import { byId as $ } from './ui/dom.ts';

const next = safeNext(new URLSearchParams(location.search).get('next'));
const RESEND_AFTER = 30; // seconds

const emailForm = $<HTMLFormElement>('email-form');
const codeForm = $<HTMLFormElement>('code-form');
const emailInput = $<HTMLInputElement>('email');
const codeInput = $<HTMLInputElement>('code');
const emailError = $('email-error');
const codeError = $('code-error');
const sentTo = $('sent-to');
const resendBtn = $<HTMLButtonElement>('resend');
const googleBtn = $<HTMLButtonElement>('google');
const unavailable = $('unavailable');

let email = '';
let timer = 0;

const busy = (form: HTMLFormElement, on: boolean) => {
  form.querySelectorAll<HTMLButtonElement | HTMLInputElement>('button, input').forEach((el) => { el.disabled = on; });
  form.setAttribute('aria-busy', String(on));
};

function show(step: 'email' | 'code') {
  emailForm.hidden = step !== 'email';
  codeForm.hidden = step !== 'code';
  (step === 'email' ? emailInput : codeInput).focus();
}

function startResendTimer() {
  let left = RESEND_AFTER;
  resendBtn.disabled = true;
  resendBtn.textContent = `Resend in ${left}s`;
  clearInterval(timer);
  timer = window.setInterval(() => {
    left -= 1;
    if (left > 0) { resendBtn.textContent = `Resend in ${left}s`; return; }
    clearInterval(timer);
    resendBtn.disabled = false;
    resendBtn.textContent = 'Resend code';
  }, 1000);
}

const messageFor = (status: number | undefined, fallback: string) =>
  status === 429 ? 'Too many tries. Wait a few minutes and try again.' : fallback;

async function sendCode(): Promise<boolean> {
  const { error } = await authClient.emailOtp.sendVerificationOtp({ email, type: 'sign-in' });
  if (error) {
    (codeForm.hidden ? emailError : codeError).textContent = messageFor(error.status, "We couldn't send the code. Check the address and try again.");
    return false;
  }
  return true;
}

emailForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  emailError.textContent = '';
  email = emailInput.value.trim().toLowerCase();
  if (!emailInput.checkValidity() || !email) { emailError.textContent = 'Enter a valid email address.'; emailInput.focus(); return; }
  busy(emailForm, true);
  const ok = await sendCode();
  busy(emailForm, false);
  if (!ok) { emailInput.focus(); return; }
  sentTo.textContent = email;
  codeInput.value = '';
  codeError.textContent = '';
  show('code');
  startResendTimer();
});

codeInput.addEventListener('input', () => {
  codeInput.value = codeInput.value.replace(/\D/g, '').slice(0, 6);
  codeError.textContent = '';
  if (codeInput.value.length === 6) codeForm.requestSubmit();
});

codeForm.addEventListener('submit', async (e) => {
  e.preventDefault();
  const otp = codeInput.value;
  if (!/^\d{6}$/.test(otp)) { codeError.textContent = 'Enter the 6-digit code from the email.'; codeInput.focus(); return; }
  busy(codeForm, true);
  const { error } = await authClient.signIn.emailOtp({ email, otp });
  if (error) {
    busy(codeForm, false);
    if (resendBtn.textContent?.startsWith('Resend in')) resendBtn.disabled = true;
    codeError.textContent = messageFor(error.status, "That code didn't work. Check it, or send a new one.");
    codeInput.select();
    return;
  }
  location.replace(next);
});

resendBtn.addEventListener('click', async () => {
  codeError.textContent = '';
  resendBtn.disabled = true;
  if (await sendCode()) { startResendTimer(); codeError.textContent = ''; $('code-note').textContent = 'New code sent.'; }
  else resendBtn.disabled = false;
});

$('change-email').addEventListener('click', () => { clearInterval(timer); show('email'); emailInput.select(); });

googleBtn.addEventListener('click', async () => {
  googleBtn.disabled = true;
  const callbackURL = new URL(next, location.href).href;
  const { error } = await authClient.signIn.social({ provider: 'google', callbackURL, errorCallbackURL: location.href });
  if (error) { googleBtn.disabled = false; emailError.textContent = "Google sign-in isn't available right now. Use your email instead."; }
});

// Google sends people back here with ?error=... if they cancel or something fails.
if (new URLSearchParams(location.search).has('error')) emailError.textContent = "Google sign-in didn't finish. Try again, or use your email.";

(async () => {
  const [config, account] = await Promise.all([getAuthConfig(), getAccount()]);
  if (account) { location.replace(next); return; }
  if (!config) {
    unavailable.hidden = false;
    emailForm.hidden = true;
    return;
  }
  $('google-wrap').hidden = !config.google;
  emailForm.hidden = false;
  emailInput.focus();
})();
