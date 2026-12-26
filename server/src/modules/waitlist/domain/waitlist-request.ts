import { invalidRequest } from '../../../common/domain-error';
import { MAX_SEATS_PER_HOLD } from '../../../config/rules';

export interface WaitlistRequest {
  section: string;
  count: number;
}

/** Reads the body of a request. Whether the section exists is checked later, in the database. */
export function readWaitlistRequest(body: unknown): WaitlistRequest {
  const { section, count } = (body ?? {}) as { section?: unknown; count?: unknown };
  if (typeof section !== 'string' || !/^[A-Z]$/.test(section)) throw invalidRequest('Choose a section, for example "B"');
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > MAX_SEATS_PER_HOLD) {
    throw invalidRequest(`Ask for 1 to ${MAX_SEATS_PER_HOLD} seats`);
  }
  return { section, count };
}
