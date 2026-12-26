import type { Db } from '../../src/modules/events/infrastructure/create-event';

/** 95% of the values are this small or smaller. */
export function percentile95(values: number[]): number {
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1]!;
}

/**
 * Counts in the database, not from the responses. A seat is double booked if it is booked and also belongs
 * to another booking or active hold (R1). It doesn't look at hold_seats.live or seats.status, because a
 * bug could make those wrong too.
 */
export async function countSeats(db: Db, eventId: string): Promise<{ booked: number; doubleBooked: number }> {
  const [seats] = await db.query(
    `SELECT count(*)::int AS "booked", (count(*) FILTER (WHERE owners > 1))::int AS "doubleBooked"
     FROM (
       SELECT hs.seat_id, count(*) AS owners, count(b.id) AS bookings
       FROM holds h JOIN hold_seats hs ON hs.hold_id = h.id LEFT JOIN bookings b ON b.hold_id = h.id
       WHERE h.event_id = $1 AND (h.status = 'active' OR b.id IS NOT NULL)
       GROUP BY hs.seat_id
     ) AS seat
     WHERE bookings > 0`,
    [eventId],
  );
  return seats;
}
