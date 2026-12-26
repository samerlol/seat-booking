import type { DataSource } from 'typeorm';
import { expireOverdueHold } from './end-hold';
import { ApiError, eventNotFound, invalidRequest } from './errors';
import { HOLD_MINUTES, MAX_SEATS_PER_HOLD } from './rules';

export interface Hold {
  holdId: string;
  seatIds: string[];
  status: 'active';
  expiresAt: Date;
}

/**
 * Holds all the seats or none of them (R3). The order of the steps matters:
 * lock the seats, then check, then write. Every check comes before the first write.
 */
export async function createHold(db: DataSource, eventId: string, userId: string, body: unknown): Promise<Hold> {
  await expireOverdueHold(db, eventId, userId);
  return db.transaction(async (tx) => {
    const seatIds = readSeatIds(body);

    // 1. Lock. Requests for the same seat now wait here, one behind the other.
    //    ORDER BY makes everyone lock in the same order, so two requests can't block each other.
    const seats: { id: string; status: string }[] = await tx.query(
      `SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDER BY id FOR UPDATE`,
      [eventId, seatIds],
    );
    if (seats.length < seatIds.length) {
      const event = await tx.query(`SELECT 1 FROM events WHERE id = $1`, [eventId]);
      if (event.length === 0) throw eventNotFound();
      const known = new Set(seats.map((seat) => seat.id));
      throw invalidRequest(`Unknown seats: ${seatIds.filter((id) => !known.has(id)).join(', ')}`);
    }

    // 2. Check. This must come after the lock. The same user may have taken these seats while we waited.
    const activeHold = await tx.query(
      `SELECT 1 FROM holds WHERE event_id = $1 AND user_id = $2 AND status = 'active'`,
      [eventId, userId],
    );
    if (activeHold.length > 0) throw activeHoldExists();
    const unavailable = seats.filter((seat) => seat.status !== 'free').map((seat) => seat.id);
    if (unavailable.length > 0) throw seatUnavailable(unavailable);

    // 3. Write. If the same user is getting other seats at this moment, this waits for that request
    //    and then inserts nothing (R2).
    const [hold] = await tx.query(
      `INSERT INTO holds (event_id, user_id, status, created_at, expires_at)
       SELECT $1, $2, 'active', clock.now, clock.now + make_interval(mins => $3)
       FROM (SELECT clock_timestamp() AS now) AS clock
       ON CONFLICT (event_id, user_id) WHERE status = 'active' DO NOTHING
       RETURNING id, expires_at`,
      [eventId, userId, HOLD_MINUTES],
    );
    if (!hold) throw activeHoldExists();
    await tx.query(`INSERT INTO hold_seats (hold_id, event_id, seat_id) SELECT $1, $2, unnest($3::text[])`, [
      hold.id,
      eventId,
      seatIds,
    ]);
    await tx.query(`UPDATE seats SET status = 'held' WHERE event_id = $1 AND id = ANY($2)`, [eventId, seatIds]);

    return { holdId: hold.id, seatIds, status: 'active', expiresAt: hold.expires_at };
  });
}

function readSeatIds(body: unknown): string[] {
  const seatIds = (body as { seatIds?: unknown } | undefined)?.seatIds;
  if (!Array.isArray(seatIds) || seatIds.length === 0) throw invalidRequest('Choose at least one seat');
  if (seatIds.length > MAX_SEATS_PER_HOLD) throw invalidRequest(`Choose at most ${MAX_SEATS_PER_HOLD} seats`);
  // Also keeps out characters that Postgres can't store. Whether the seat exists is checked later.
  if (!seatIds.every((id) => typeof id === 'string' && /^[A-Z]-\d{1,2}-\d{1,2}$/.test(id))) {
    throw invalidRequest('A seat id looks like B-4-7');
  }
  if (new Set(seatIds).size < seatIds.length) throw invalidRequest('Choose each seat only once');
  return seatIds;
}

const activeHoldExists = () =>
  new ApiError(409, 'ACTIVE_HOLD_EXISTS', 'You already have an active hold. Confirm or cancel it first');

function seatUnavailable(seatIds: string[]): ApiError {
  const message =
    seatIds.length === 1
      ? `Seat ${seatIds[0]} is not free`
      : `Seats ${seatIds.slice(0, -1).join(', ')} and ${seatIds.at(-1)} are not free`;
  return new ApiError(409, 'SEAT_UNAVAILABLE', message, { unavailable: seatIds });
}
