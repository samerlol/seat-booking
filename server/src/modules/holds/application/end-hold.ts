import type { DataSource, EntityManager } from 'typeorm';
import { DomainError } from '../../../common/domain-error';
import { isUuid } from '../../../common/is-uuid';

/**
 * The three ways a hold can end: confirm, cancel and expire.
 * Each one locks the hold first, so they run one after the other and only the first can win (R5).
 */

/** A section whose waitlist has to be checked, because seats were released there. */
export interface Section {
  eventId: string;
  section: string;
}

interface LockedHold {
  id: string;
  eventId: string;
  userId: string;
  status: 'active' | 'confirmed' | 'expired' | 'cancelled';
  /** The expiry time has passed. The hold is over, even if its status is still "active". */
  overdue: boolean;
  seatIds: string[];
}

/** Runs in the caller's transaction. Every check comes before the first write, as in createHold. */
export async function confirmHold(tx: EntityManager, holdId: string, userId: string) {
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
}

export function cancelHold(db: DataSource, holdId: string, userId: string): Promise<Section[]> {
  return db.transaction(async (tx) => {
    await lockSections(tx, holdId);
    const hold = await lockHold(tx, holdId);
    if (!hold || hold.userId !== userId) throw holdNotFound();
    if (hold.status !== 'active' || hold.overdue) throw holdNotActive();
    return release(tx, hold, 'cancelled');
  });
}

/** Does nothing if the hold is not overdue or has already ended, so it is safe to run early or twice. */
export function expireHold(db: DataSource, holdId: string): Promise<Section[]> {
  return db.transaction(async (tx) => {
    await lockSections(tx, holdId);
    const hold = await lockHold(tx, holdId);
    if (!hold || hold.status !== 'active' || !hold.overdue) return [];
    return release(tx, hold, 'expired');
  });
}

/** If the user's hold is overdue but no worker has noticed yet, expire it now. */
export async function expireOverdueHold(db: DataSource, eventId: string, userId: string): Promise<Section[]> {
  const [hold] = await db.query(
    `SELECT id FROM holds
     WHERE event_id = $1 AND user_id = $2 AND status = 'active' AND expires_at <= clock_timestamp()`,
    [eventId, userId],
  );
  return hold ? expireHold(db, hold.id) : [];
}

/**
 * Locks the sections of a hold that may be released, before any of its seats. A worker locks in the same order.
 * If we locked the seats first, a worker could hold the section and wait for our seat while we wait for
 * the section: a deadlock.
 */
async function lockSections(tx: EntityManager, holdId: string): Promise<void> {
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
async function lockHold(tx: EntityManager, holdId: string): Promise<LockedHold | null> {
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

/**
 * Frees the seats. If somebody is waiting for a section, its seats become "releasing" instead: users still see
 * them as held, until a worker has checked the waitlist. Returns the sections that need that check.
 */
async function release(tx: EntityManager, hold: LockedHold, status: 'cancelled' | 'expired'): Promise<Section[]> {
  await tx.query(`UPDATE holds SET status = $2 WHERE id = $1`, [hold.id, status]);
  await tx.query(`UPDATE hold_seats SET live = false WHERE hold_id = $1`, [hold.id]);
  await tx.query(
    `UPDATE seats s SET status = CASE WHEN EXISTS (
       SELECT 1 FROM waitlist_entries e
       WHERE e.event_id = s.event_id AND e.section = s.section AND e.status = 'waiting') THEN 'releasing' ELSE 'free' END
     WHERE s.event_id = $1 AND s.id = ANY($2)`,
    [hold.eventId, hold.seatIds],
  );
  const [sections] = await tx.query(
    `UPDATE sections SET needs_check = true WHERE event_id = $1 AND section IN (
       SELECT section FROM seats WHERE event_id = $1 AND id = ANY($2) AND status = 'releasing')
     RETURNING event_id AS "eventId", section`,
    [hold.eventId, hold.seatIds],
  );
  return sections;
}

/** B-4-9 comes before B-4-10. */
const bySeatNumber = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });

const holdNotFound = () => new DomainError('HOLD_NOT_FOUND', 'This hold does not exist');
const holdExpired = () => new DomainError('HOLD_EXPIRED', 'This hold has expired and its seats were released');
const holdNotActive = () => new DomainError('HOLD_NOT_ACTIVE', 'This hold has already ended');
