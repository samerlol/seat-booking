const LOCK_TIMEOUT = '55P03';
const STATEMENT_TIMEOUT = '57014';
/** The pool has no error codes: no connection became free in time, or Postgres did not accept a new one in time. */
const NO_CONNECTION = ['timeout exceeded when trying to connect', 'Connection terminated due to connection timeout'];

/** True if we gave up waiting (see SERVICE_LIMITS). Nothing was written, so the same request may work a moment later. */
export function isDatabaseBusy(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  const { code } = error as { code?: string };
  return code === LOCK_TIMEOUT || code === STATEMENT_TIMEOUT || NO_CONNECTION.includes(error.message);
}
