import type { Pool } from 'pg';
import { PROXY, send } from './api';
import { uniqueId } from './db';
import { confirm, hold } from './holds';
import { waitUntil } from './wait';

export const join = (eventId: string, user: string, section: unknown, count: unknown, api = PROXY) =>
  send('POST', `${api}/events/${eventId}/waitlist`, { user, body: { section, count } });
export const leave = (entryId: string, user: string, api = PROXY) =>
  send('DELETE', `${api}/waitlist/${entryId}`, { user });

/** Books every seat of a section through the API, except the ones in `keep`. */
export async function sellOut(eventId: string, section: string, keep: string[]): Promise<void> {
  const seats = Array.from({ length: 100 }, (_, i) => `${section}-${Math.floor(i / 10) + 1}-${(i % 10) + 1}`);
  const toSell = seats.filter((seat) => !keep.includes(seat));
  const buyers = Array.from({ length: Math.ceil(toSell.length / 6) }, (_, i) => toSell.slice(i * 6, i * 6 + 6));
  const replies = await Promise.all(
    buyers.map(async (seatIds) => {
      const buyer = uniqueId('buyer');
      const { body } = await hold(eventId, buyer, seatIds);
      return confirm(body.holdId, buyer);
    }),
  );
  if (replies.some((reply) => reply.status !== 200)) throw new Error('Could not sell out the section');
}

/** Waits until the workers have finished with every section of the event. */
export function waitUntilServed(db: Pool, eventId: string): Promise<void> {
  return waitUntil('the waitlist to be served', async () => {
    const { rows } = await db.query(`SELECT section FROM sections WHERE event_id = $1 AND needs_check`, [eventId]);
    return { done: rows.length === 0, saw: rows };
  });
}

/** Everyone who ever got an offer, with its seats: { sara: ['B-1-1'] }. */
export async function offers(db: Pool, eventId: string): Promise<Record<string, string[]>> {
  const { rows } = await db.query(
    `SELECT h.user_id, array_agg(hs.seat_id ORDER BY hs.seat_id) AS seats
     FROM holds h JOIN hold_seats hs ON hs.hold_id = h.id
     WHERE h.event_id = $1 AND h.waitlist_entry_id IS NOT NULL GROUP BY h.id, h.user_id`,
    [eventId],
  );
  if (new Set(rows.map((row) => row.user_id)).size < rows.length) throw new Error('A user has two offers');
  return Object.fromEntries(rows.map((row) => [row.user_id, row.seats]));
}
