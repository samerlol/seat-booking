import type { DataSource, EntityManager } from 'typeorm';
import { ApiError } from './errors';

/**
 * The three ways a hold can end: confirm, cancel and expire.
 * Each one locks the hold first, so they run one after the other and only the first can win (R5).
 */

interface LockedHold {
  id: string;
  eventId: string;
  userId: string;
  status: 'active' | 'confirmed' | 'expired' | 'cancelled';
  /** The expiry time has passed. The hold is over, even if its status is still "active". */
  overdue: boolean;
  seatIds: string[];
}

export function confirmHold(db: DataSource, holdId: string, userId: string) {
  return db.transaction(async (tx) => {
    const hold = await lockHold(tx, holdId);
    if (!hold || hold.userId !== userId) throw holdNotFound();
    if (hold.status === 'expired' || (hold.status === 'active' && hold.overdue)) throw holdExpired();
    if (hold.status !== 'active') throw holdNotActive();

    await tx.query(`UPDATE holds SET status = 'confirmed' WHERE id = $1`, [hold.id]);
    await tx.query(`UPDATE seats SET status = 'booked' WHERE event_id = $1 AND id = ANY($2)`, [
      hold.eventId,
      hold.seatIds,
    ]);
    const [booking] = await tx.query(`INSERT INTO bookings (hold_id) VALUES ($1) RETURNING id`, [hold.id]);
    return { bookingId: booking.id as string, seatIds: hold.seatIds.sort(bySeatNumber) };
  });
}

export async function cancelHold(db: DataSource, holdId: string, userId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const hold = await lockHold(tx, holdId);
    if (!hold || hold.userId !== userId) throw holdNotFound();
    if (hold.status !== 'active' || hold.overdue) throw holdNotActive();
    await release(tx, hold, 'cancelled');
  });
}

/** Does nothing if the hold is not overdue or has already ended, so it is safe to run early or twice. */
export async function expireHold(db: DataSource, holdId: string): Promise<void> {
  await db.transaction(async (tx) => {
    const hold = await lockHold(tx, holdId);
    if (!hold || hold.status !== 'active' || !hold.overdue) return;
    await release(tx, hold, 'expired');
  });
}

/** If the user's hold is overdue but no worker has noticed yet, expire it now. */
export async function expireOverdueHold(db: DataSource, eventId: string, userId: string): Promise<void> {
  const [hold] = await db.query(
    `SELECT id FROM holds
     WHERE event_id = $1 AND user_id = $2 AND status = 'active' AND expires_at <= clock_timestamp()`,
    [eventId, userId],
  );
  if (hold) await expireHold(db, hold.id);
}

/** Locks the hold, then its seats in id order. Only then reads the clock, because waiting takes time. */
async function lockHold(tx: EntityManager, holdId: string): Promise<LockedHold | null> {
  if (!/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(holdId)) return null;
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

async function release(tx: EntityManager, hold: LockedHold, status: 'cancelled' | 'expired'): Promise<void> {
  await tx.query(`UPDATE holds SET status = $2 WHERE id = $1`, [hold.id, status]);
  await tx.query(`UPDATE hold_seats SET live = false WHERE hold_id = $1`, [hold.id]);
  await tx.query(`UPDATE seats SET status = 'free' WHERE event_id = $1 AND id = ANY($2)`, [hold.eventId, hold.seatIds]);
}

/** B-4-9 comes before B-4-10. */
const bySeatNumber = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

const holdNotFound = () => new ApiError(404, 'HOLD_NOT_FOUND', 'This hold does not exist');
const holdExpired = () => new ApiError(409, 'HOLD_EXPIRED', 'This hold has expired and its seats were released');
const holdNotActive = () => new ApiError(409, 'HOLD_NOT_ACTIVE', 'This hold has already ended');
