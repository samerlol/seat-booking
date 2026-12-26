/**
 * The numbers from the task's rules. Change a rule here.
 * The page has its own copies: 6 seats and 50 characters in web/shared/rules.ts, "6 seats" in
 * web/shared/texts.ts, and "10 minutes" in web/shared/problems.ts.
 */
export const MAX_USER_ID_LENGTH = 50;
export const MAX_SEATS_PER_HOLD = 6;
export const HOLD_MINUTES = 10;
export const MAX_HOLD_REQUESTS = 10; // per RATE_LIMIT_SECONDS
export const MAX_HOLD_REQUESTS_WITHOUT_REDIS = 20; // the same, but each API counts alone
export const MAX_JOIN_REQUESTS = 20; // per RATE_LIMIT_SECONDS, our own rule
export const MAX_CONFIRM_REQUESTS = 30; // per RATE_LIMIT_SECONDS, our own rule
export const RATE_LIMIT_SECONDS = 60;
export const USERS_PER_ADDRESS_MINUTES = HOLD_MINUTES; // a name counts for as long as its hold can live
export const MAX_IDEMPOTENCY_KEY_LENGTH = 255;
export const IDEMPOTENCY_KEY_HOURS = 24;
