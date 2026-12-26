import { Injectable } from '@nestjs/common';
import { isUuid } from '../../../common/is-uuid';
import type { Tx } from '../../../infrastructure/database/database';
import type { Section } from '../../events/domain/section';
import type { WaitlistRequest } from '../domain/waitlist-request';

export type EntryStatus = 'waiting' | 'offered' | 'cancelled';

export interface WaitingEntry {
  id: string;
  userId: string;
  count: number;
}

@Injectable()
export class WaitlistRepository {
  /** Returns the id of the new entry, or null if the user is already waiting for this section. */
  async insertEntry(tx: Tx, eventId: string, userId: string, { section, count }: WaitlistRequest): Promise<string | null> {
    const [entry] = await tx.query(
      `INSERT INTO waitlist_entries (event_id, user_id, section, count) VALUES ($1, $2, $3, $4)
       ON CONFLICT (event_id, user_id, section) WHERE status = 'waiting' DO NOTHING RETURNING id`,
      [eventId, userId, section, count],
    );
    return entry?.id ?? null;
  }

  async countWaiting(tx: Tx, { eventId, section }: Section): Promise<number> {
    const [waiting] = await tx.query(
      `SELECT count(*)::int AS people FROM waitlist_entries WHERE event_id = $1 AND section = $2 AND status = 'waiting'`,
      [eventId, section],
    );
    return waiting.people;
  }

  /** Returns false if the user has no such entry that is still waiting. */
  async cancelWaitingEntry(tx: Tx, entryId: string, userId: string): Promise<boolean> {
    if (!isUuid(entryId)) return false;
    const [, left] = await tx.query(
      `UPDATE waitlist_entries SET status = 'cancelled' WHERE id = $1 AND user_id = $2 AND status = 'waiting'`,
      [entryId, userId],
    );
    return left === 1;
  }

  async findStatus(tx: Tx, entryId: string, userId: string): Promise<EntryStatus | null> {
    if (!isUuid(entryId)) return null;
    const [entry] = await tx.query(`SELECT status FROM waitlist_entries WHERE id = $1 AND user_id = $2`, [
      entryId,
      userId,
    ]);
    return entry?.status ?? null;
  }

  /**
   * The first 20 people who would be happy with this number of seats, in the order they joined.
   * People with an active hold are left out and keep their place for next time (R2).
   */
  async findEntriesThatFit(tx: Tx, { eventId, section }: Section, freeSeats: number): Promise<WaitingEntry[]> {
    const entries: { id: string; user_id: string; count: number }[] = await tx.query(
      `SELECT id, user_id, count FROM waitlist_entries e
       WHERE event_id = $1 AND section = $2 AND status = 'waiting' AND count <= $3
         AND NOT EXISTS (
           SELECT 1 FROM holds h WHERE h.event_id = e.event_id AND h.user_id = e.user_id AND h.status = 'active')
       ORDER BY seq LIMIT 20`,
      [eventId, section, freeSeats],
    );
    return entries.map(({ id, user_id, count }) => ({ id, userId: user_id, count }));
  }

  /** Returns false if the entry is not waiting any more. */
  async lockWaitingEntryForUpdate(tx: Tx, entryId: string): Promise<boolean> {
    const [waiting] = await tx.query(
      `SELECT 1 FROM waitlist_entries WHERE id = $1 AND status = 'waiting' FOR UPDATE`,
      [entryId],
    );
    return waiting !== undefined;
  }

  async markOffered(tx: Tx, entryId: string): Promise<void> {
    await tx.query(`UPDATE waitlist_entries SET status = 'offered' WHERE id = $1`, [entryId]);
  }

  async findOverdueHoldIdsOfWaitingUsers(tx: Tx, { eventId, section }: Section): Promise<string[]> {
    const holds: { id: string }[] = await tx.query(
      `SELECT h.id FROM waitlist_entries e JOIN holds h ON h.event_id = e.event_id AND h.user_id = e.user_id
       WHERE e.event_id = $1 AND e.section = $2 AND e.status = 'waiting'
         AND h.status = 'active' AND h.expires_at <= clock_timestamp()`,
      [eventId, section],
    );
    return holds.map((hold) => hold.id);
  }
}
