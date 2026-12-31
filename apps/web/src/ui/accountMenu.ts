/**
 * ui/accountMenu.ts
 * The account button in the top bar. Signed out: a "Sign in" link. Signed in: the
 * person's initial, opening a small menu with their email and "Sign out".
 * Hidden when there is no API, so the static build stays a guest-only planner.
 */

import { getAccount } from '../auth/api.ts';
import type { Account } from '../auth/api.ts';

const here = () => location.pathname.split('/').pop() || 'index.html';
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const initial = (a: Account) => (a.name || a.email).trim().charAt(0).toUpperCase() || '?';

export async function mountAccountMenu(slot: HTMLElement): Promise<Account | null> {
  const account = await getAccount();
  if (account === undefined) return null; // no API: stay a guest app, show nothing

  if (!account) {
    slot.innerHTML = `<a class="btn account-signin" href="login.html?next=${encodeURIComponent(here())}" aria-label="Sign in">
      <svg class="i" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/></svg>
      <span class="hide-md">Sign in</span>
    </a>`;
    slot.hidden = false;
    return null;
  }

  slot.innerHTML = `
    <button class="avatar-btn" type="button" id="account-btn" aria-haspopup="menu" aria-expanded="false" aria-controls="account-menu" aria-label="Account">
      ${account.image ? `<img src="${esc(account.image)}" alt="" referrerpolicy="no-referrer">` : `<span aria-hidden="true">${esc(initial(account))}</span>`}
    </button>
    <div class="account-menu" id="account-menu" role="menu" hidden>
      <p class="account-who">${account.name && account.name !== account.email ? `<strong>${esc(account.name)}</strong>` : ''}<span>${esc(account.email)}</span></p>
      <button class="menu-item" type="button" role="menuitem" id="sign-out">Sign out</button>
    </div>`;
  slot.hidden = false;

  const btn = slot.querySelector<HTMLButtonElement>('#account-btn')!;
  const menu = slot.querySelector<HTMLDivElement>('#account-menu')!;
  const setOpen = (open: boolean) => {
    menu.hidden = !open;
    btn.setAttribute('aria-expanded', String(open));
    if (open) menu.querySelector<HTMLButtonElement>('[role="menuitem"]')?.focus();
  };
  btn.addEventListener('click', () => setOpen(menu.hidden === true));
  document.addEventListener('click', (e) => { if (!slot.contains(e.target as Node)) setOpen(false); });
  slot.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !menu.hidden) { setOpen(false); btn.focus(); }
  });
  slot.querySelector<HTMLButtonElement>('#sign-out')!.addEventListener('click', async (e) => {
    const b = e.currentTarget as HTMLButtonElement;
    b.disabled = true;
    try {
      const { authClient } = await import('../auth/client.ts');
      await authClient.signOut();
    } catch { /* reload shows the real state either way */ }
    location.reload();
  });
  return account;
}
