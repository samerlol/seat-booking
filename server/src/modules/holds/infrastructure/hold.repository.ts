import { Injectable } from '@nestjs/common';
import { isUuid } from '../../../common/is-uuid';
import { HOLD_MINUTES } from '../../../config/rules';
import type { Tx } from '../../../infrastructure/database/database';
import type { HoldStatus, LockedHold } from '../domain/hold';

/** The most overdue holds that the sweep reads at a time. */
export const OVERDUE_HOLDS_AT_ONCE = 100;

@Injectable()
export class HoldRepository {
  async hasActiveHold(tx: Tx, eventId: string, userId: string): Promise<boolean> {
    const activeHold = await tx.query(
      `SELECT 1 FROM holds WHERE event_id = $1 AND user_id = $2 AND status = 'active'`,
      [eventId, userId],
    );
    return activeHold.length > 0;
  }

  /**
   * Inserts an active hold, for a user's own request or for a waitlist offer. The caller has locked free seats.
   * Returns null if the user already has an active hold (R2). If the same user is getting another hold at
   * this moment, this waits to see how that ends.
   */
  async insertActiveHold(
    tx: Tx,
    eventId: string,
    userId: string,
    waitlistEntryId: string | null = null,
  ): Promise<{ id: string; expiresAt: Date } | null> {
    const [hold] = await tx.query(
      `INSERT INTO holds (event_id, user_id, status, created_at, expires_at, waitlist_entry_id)
       SELECT $1, $2, 'active', clock.now, clock.now + make_interval(mins => $3), $4
       FROM (SELECT clock_timestamp() AS now) AS clock
       ON CONFLICT (event_id, user_id) WHERE status = 'active' DO NOTHING
       RETURNING id, expires_at`,
      [eventId, userId, HOLD_MINUTES, waitlistEntryId],
    );
    return hold ? { id: hold.id, expiresAt: hold.expires_at } : null;
  }

  async insertHoldSeats(tx: Tx, holdId: string, eventId: string, seatIds: string[]): Promise<void> {
    await tx.query(`INSERT INTO hold_seats (hold_id, event_id, seat_id) SELECT $1, $2, unnest($3::text[])`, [
      holdId,
      eventId,
      seatIds,
    ]);
  }

  /** The user's hold, if it is overdue but no worker has noticed yet. */
  async findOverdueHoldId(tx: Tx, eventId: string, userId: string): Promise<string | undefined> {
    const [hold] = await tx.query(
      `SELECT id FROM holds
       WHERE event_id = $1 AND user_id = $2 AND status = 'active' AND expires_at <= clock_timestamp()`,
      [eventId, userId],
    );
    return hold?.id;
  }

  /** The oldest overdue holds of all users, for the sweep. */
  async findOverdueHoldIds(tx: Tx): Promise<string[]> {
    const overdue: { id: string }[] = await tx.query(
      `SELECT id FROM holds WHERE status = 'active' AND expires_at <= clock_timestamp() ORDER BY expires_at LIMIT $1`,
      [OVERDUE_HOLDS_AT_ONCE],
    );
    return overdue.map((hold) => hold.id);
  }

  /**
   * Locks the sections of a hold that may be released, before any of its seats. A worker locks in the same order.
   * If we locked the seats first, a worker could hold the section and wait for our seat while we wait for
   * the section: a deadlock.
   */
  async lockSectionsOfHoldForUpdate(tx: Tx, holdId: string): Promise<void> {
    if (!isUuid(holdId)) return;
    await tx.query(
      `SELECT 1 FROM sections WHERE (event_id, section) IN (
         SELECT s.event_id, s.section FROM hold_seats hs
         JOIN seats s ON s.event_id = hs.event_id AND s.id = hs.seat_id WHERE hs.hold_id = $1)
       ORDER BY section FOR UPDATE`,
      [holdId],
    );
  }

  /** Locks the hold, then its seats in id order. Only then reads the clock, because waiting takes time. */
  async lockHoldAndSeatsForUpdate(tx: Tx, holdId: string): Promise<LockedHold | null> {
    if (!isUuid(holdId)) return null;
    const [hold] = await tx.query(`SELECT event_id, user_id, status FROM holds WHERE id = $1 FOR UPDATE`, [holdId]);
    if (!hold) return null;
    const seats: { id: string }[] = await tx.query(
      `SELECT s.id FROM hold_seats hs JOIN seats s ON s.event_id = hs.event_id AND s.id = hs.seat_id
       WHERE hs.hold_id = $1 ORDER BY s.id FOR UPDATE OF s`,
      [holdId],
    );
    // clock_timestamp() is the real time. now() would be the time this transaction started.
    const [clock] = await tx.query(`SELECT expires_at <= clock_timestamp() AS overdue FROM holds WHERE id = $1`, [holdId]);
    return {
      id: holdId,
      eventId: hold.event_id,
      userId: hold.user_id,
      status: hold.status,
      overdue: clock.overdue,
      seatIds: seats.map((seat) => seat.id),
    };
  }

  async markConfirmed(tx: Tx, holdId: string): Promise<void> {
    await tx.query(`UPDATE holds SET status = 'confirmed' WHERE id = $1`, [holdId]);
  }

  /** The seats don't belong to the hold any more. What happens to the seats themselves is up to the caller. */
  async markEnded(tx: Tx, holdId: string, status: Extract<HoldStatus, 'cancelled' | 'expired'>): Promise<void> {
    await tx.query(`UPDATE holds SET status = $2 WHERE id = $1`, [holdId, status]);
    await tx.query(`UPDATE hold_seats SET live = false WHERE hold_id = $1`, [holdId]);
  }
}
