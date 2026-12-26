import { DomainError, eventNotFound, invalidRequest } from '../../../common/domain-error';
import { isUuid } from '../../../common/is-uuid';
import { MAX_SEATS_PER_HOLD } from '../../../config/rules';
import type { Database } from '../../../infrastructure/database/database';

export function joinWaitlist(db: Database, eventId: string, userId: string, body: unknown) {
  return db.transaction(async (tx) => {
    const { section, count } = readEntry(body);

    // People join one at a time, so seq follows the order of the commits and nobody is told the same position twice.
    const [locked] = await tx.query(`SELECT 1 FROM sections WHERE event_id = $1 AND section = $2 FOR UPDATE`, [
      eventId,
      section,
    ]);
    if (!locked) {
      const [event] = await tx.query(`SELECT 1 FROM events WHERE id = $1`, [eventId]);
      throw event ? invalidRequest(`There is no section ${section}`) : eventNotFound();
    }

    const [entry] = await tx.query(
      `INSERT INTO waitlist_entries (event_id, user_id, section, count) VALUES ($1, $2, $3, $4)
       ON CONFLICT (event_id, user_id, section) WHERE status = 'waiting' DO NOTHING RETURNING id`,
      [eventId, userId, section, count],
    );
    if (!entry) {
      throw new DomainError('ALREADY_ON_WAITLIST', `You are already on the waitlist for section ${section}`);
    }
    // This entry is the newest, so its position is the number of people waiting.
    const [waiting] = await tx.query(
      `SELECT count(*)::int AS people FROM waitlist_entries WHERE event_id = $1 AND section = $2 AND status = 'waiting'`,
      [eventId, section],
    );
    return { entryId: entry.id, section, count, status: 'waiting', position: waiting.people };
  });
}

export async function leaveWaitlist(db: Database, entryId: string, userId: string): Promise<void> {
  if (!isUuid(entryId)) throw entryNotFound();
  const [, left] = await db.query(
    `UPDATE waitlist_entries SET status = 'cancelled' WHERE id = $1 AND user_id = $2 AND status = 'waiting'`,
    [entryId, userId],
  );
  if (left === 1) return;
  const [entry] = await db.query(`SELECT status FROM waitlist_entries WHERE id = $1 AND user_id = $2`, [
    entryId,
    userId,
  ]);
  if (!entry) throw entryNotFound();
  if (entry.status === 'offered') {
    throw new DomainError('ENTRY_NOT_WAITING', 'You already got an offer for this entry');
  }
}

function readEntry(body: unknown): { section: string; count: number } {
  const { section, count } = (body ?? {}) as { section?: unknown; count?: unknown };
  if (typeof section !== 'string' || !/^[A-Z]$/.test(section)) throw invalidRequest('Choose a section, for example "B"');
  if (typeof count !== 'number' || !Number.isInteger(count) || count < 1 || count > MAX_SEATS_PER_HOLD) {
    throw invalidRequest(`Ask for 1 to ${MAX_SEATS_PER_HOLD} seats`);
  }
  return { section, count };
}

const entryNotFound = () => new DomainError('ENTRY_NOT_FOUND', 'This waitlist entry does not exist');
