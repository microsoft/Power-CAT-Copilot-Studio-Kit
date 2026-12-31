/**
 * Dev-only diagnostics for the Conversation KPIs feature. Production builds
 * must not log data samples (they can contain user content) or retain
 * diagnostic state on `window`.
 */

/** True only in Vite dev builds. */
export const IS_DEV_BUILD = import.meta.env.DEV === true;

/** `console.info` in dev builds only. */
export function devInfo(...args: unknown[]): void {
  if (IS_DEV_BUILD) console.info(...args);
}

/** `console.warn` in dev builds only (for diagnostics, not real failures). */
export function devWarn(...args: unknown[]): void {
  if (IS_DEV_BUILD) console.warn(...args);
}
