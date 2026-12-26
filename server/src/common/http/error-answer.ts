import { DomainError, type ErrorCode } from '../domain-error';

/** A code that is missing here is a type error. */
const STATUS: Record<ErrorCode, number> = {
  INVALID_REQUEST: 400,
  EVENT_NOT_FOUND: 404,
  SEAT_UNAVAILABLE: 409,
  ACTIVE_HOLD_EXISTS: 409,
  HOLD_NOT_FOUND: 404,
  HOLD_EXPIRED: 409,
  HOLD_NOT_ACTIVE: 409,
  ALREADY_ON_WAITLIST: 409,
  ENTRY_NOT_FOUND: 404,
  ENTRY_NOT_WAITING: 409,
  IDEMPOTENCY_KEY_REUSED: 422,
  RATE_LIMITED: 429,
};

export interface ErrorAnswer {
  status: number;
  headers: Record<string, string>;
  body: object;
}

/** The one shape that every error has. */
export const errorBody = (code: string, message: string, details: Record<string, unknown> = {}) => ({
  error: { code, message, ...details },
});

export function refusalAnswer({ code, message, details, retryAfterSeconds }: DomainError): ErrorAnswer {
  return {
    status: STATUS[code],
    headers: retryAfterSeconds === undefined ? {} : { 'Retry-After': String(retryAfterSeconds) },
    body: errorBody(code, message, details),
  };
}

/**
 * Turns a result or a refusal into the exact status and text to send. The controllers pass this to the use cases,
 * which save the answer without knowing about HTTP.
 */
export const jsonAnswer = (successStatus: number) => (outcome: object | DomainError) => {
  const { status, body } =
    outcome instanceof DomainError ? refusalAnswer(outcome) : { status: successStatus, body: outcome };
  return { status, body: JSON.stringify(body) };
};
