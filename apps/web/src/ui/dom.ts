/**
 * dom.ts
 * Small typed DOM helpers for elements the page markup is known to contain.
 */

/** document.getElementById that throws when the element is missing, typed by the caller. */
export function byId<T extends HTMLElement = HTMLElement>(id: string): T {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id} in the page`);
  return el as T;
}

export const reducedMotion = (): boolean => matchMedia('(prefers-reduced-motion: reduce)').matches;
