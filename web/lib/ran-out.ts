import type { Me } from './api.ts';

/** Did the hold we saw last run out? Then the user must be told, because it just disappears from /me. */
export function ranOut(before: Me['activeHold'], me: Me): boolean {
  return before !== null && me.activeHold === null; // the rule the page has now, without its special cases
}
