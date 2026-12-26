/** Every reason to refuse a request. Which HTTP status each one gets is decided in common/http. */
export type ErrorCode =
  | 'INVALID_REQUEST'
  | 'EVENT_NOT_FOUND'
  | 'SEAT_UNAVAILABLE'
  | 'ACTIVE_HOLD_EXISTS'
  | 'HOLD_NOT_FOUND'
  | 'HOLD_EXPIRED'
  | 'HOLD_NOT_ACTIVE'
  | 'ALREADY_ON_WAITLIST'
  | 'ENTRY_NOT_FOUND'
  | 'ENTRY_NOT_WAITING'
  | 'IDEMPOTENCY_KEY_REUSED'
  | 'RATE_LIMITED';

/** A refusal that the client should see. `details` adds fields next to code and message. */
export class DomainError extends Error {
  constructor(
    readonly code: ErrorCode,
    message: string,
    readonly details: Record<string, unknown> = {},
    /** How long the client should wait before it tries again. */
    readonly retryAfterSeconds?: number,
  ) {
    super(message);
  }
}

export const invalidRequest = (message: string) => new DomainError('INVALID_REQUEST', message);
export const eventNotFound = () => new DomainError('EVENT_NOT_FOUND', 'This event does not exist');
