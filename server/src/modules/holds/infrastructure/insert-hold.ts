import type { EntityManager } from 'typeorm';
import { HOLD_MINUTES } from '../../../config/rules';

/**
 * Inserts an active hold, for a user's own request or for a waitlist offer. The caller has locked free seats.
 * Returns null if the user already has an active hold (R2). If the same user is getting another hold at
 * this moment, this waits to see how that ends.
 */
export async function insertHold(
  tx: EntityManager,
  eventId: string,
  userId: string,
  waitlistEntryId: string | null = null,
): Promise<{ id: string; expires_at: Date } | null> {
  const [hold = null] = await tx.query(
    `INSERT INTO holds (event_id, user_id, status, created_at, expires_at, waitlist_entry_id)
     SELECT $1, $2, 'active', clock.now, clock.now + make_interval(mins => $3), $4
     FROM (SELECT clock_timestamp() AS now) AS clock
     ON CONFLICT (event_id, user_id) WHERE status = 'active' DO NOTHING
     RETURNING id, expires_at`,
    [eventId, userId, HOLD_MINUTES, waitlistEntryId],
  );
  return hold;
}

/** Gives the seats to the hold. */
export async function takeSeats(tx: EntityManager, holdId: string, eventId: string, seatIds: string[]): Promise<void> {
  await tx.query(`INSERT INTO hold_seats (hold_id, event_id, seat_id) SELECT $1, $2, unnest($3::text[])`, [
    holdId,
    eventId,
    seatIds,
  ]);
  await tx.query(`UPDATE seats SET status = 'held' WHERE event_id = $1 AND id = ANY($2)`, [eventId, seatIds]);
}
