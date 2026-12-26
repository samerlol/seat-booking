import { invalidRequest } from '../../../common/domain-error';
import { MAX_SEATS_PER_HOLD } from '../../../config/rules';

/** Reads the seats from the body of a request. Whether they exist is checked later, in the database. */
export function readSeatIds(body: unknown): string[] {
  const seatIds = (body as { seatIds?: unknown } | undefined)?.seatIds;
  if (!Array.isArray(seatIds) || seatIds.length === 0) throw invalidRequest('Choose at least one seat');
  if (seatIds.length > MAX_SEATS_PER_HOLD) throw invalidRequest(`Choose at most ${MAX_SEATS_PER_HOLD} seats`);
  // Also keeps out characters that Postgres can't store.
  if (!seatIds.every((id) => typeof id === 'string' && /^[A-Z]-\d{1,2}-\d{1,2}$/.test(id))) {
    throw invalidRequest('A seat id looks like B-4-7');
  }
  if (new Set(seatIds).size < seatIds.length) throw invalidRequest('Choose each seat only once');
  return seatIds;
}
