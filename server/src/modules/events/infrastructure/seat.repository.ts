import { Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';
import type { SeatOnMap, SeatPosition, SeatStatus } from '../domain/seat';
import type { Section } from '../domain/section';

/** Every status is written out in the SQL, because the partial indexes and the reader need to see it. */
@Injectable()
export class SeatRepository {
  /** All seats of the event, the same for every user. Nobody's own seats are marked in here. */
  findSeats(tx: Tx, eventId: string): Promise<SeatOnMap[]> {
    return tx.query(
      `SELECT id AS "seatId", section, row, number, CASE status WHEN 'releasing' THEN 'held' ELSE status END AS status
       FROM seats WHERE event_id = $1 ORDER BY section, row, number`,
      [eventId],
    );
  }

  /**
   * Every seat that a hold of this user has ever had, as the user sees it now. The holds that are over matter too:
   * their seats have changed because of this user. Reads the tables of the holds module, to find "mine".
   * ARRAY makes Postgres read the user's holds once. With IN, it did so for each seat of an event it has no statistics for.
   */
  findSeatsOfUser(tx: Tx, eventId: string, userId: string): Promise<Pick<SeatOnMap, 'seatId' | 'status'>[]> {
    return tx.query(
      `SELECT s.id AS "seatId",
              CASE WHEN s.status = 'held' AND h.user_id = $2 AND h.expires_at > clock_timestamp() THEN 'mine'
                   WHEN s.status = 'releasing' THEN 'held'
                   ELSE s.status END AS status
       FROM seats s
       LEFT JOIN hold_seats hs ON hs.event_id = s.event_id AND hs.seat_id = s.id AND hs.live
       LEFT JOIN holds h ON h.id = hs.hold_id
       WHERE s.event_id = $1 AND s.id = ANY (ARRAY(
         SELECT own.seat_id FROM holds JOIN hold_seats own ON own.hold_id = holds.id
         WHERE holds.event_id = $1 AND holds.user_id = $2))`,
      [eventId, userId],
    );
  }

  /**
   * Requests for the same seat wait here, one behind the other. ORDER BY makes everyone lock in the same order,
   * so two requests can't block each other. Seats that don't exist are missing from the result.
   */
  lockSeatsForUpdate(tx: Tx, eventId: string, seatIds: string[]): Promise<{ id: string; status: SeatStatus }[]> {
    return tx.query(`SELECT id, status FROM seats WHERE event_id = $1 AND id = ANY($2) ORDER BY id FOR UPDATE`, [
      eventId,
      seatIds,
    ]);
  }

  /** Locks every seat of the section that can be offered to somebody on the waitlist. */
  lockOfferableSeatsForUpdate(tx: Tx, { eventId, section }: Section): Promise<SeatPosition[]> {
    return tx.query(
      `SELECT id, row, number FROM seats
       WHERE event_id = $1 AND section = $2 AND status IN ('free', 'releasing') ORDER BY id FOR UPDATE`,
      [eventId, section],
    );
  }

  async markHeld(tx: Tx, eventId: string, seatIds: string[]): Promise<void> {
    await tx.query(`UPDATE seats SET status = 'held' WHERE event_id = $1 AND id = ANY($2)`, [eventId, seatIds]);
  }

  async markBooked(tx: Tx, eventId: string, seatIds: string[]): Promise<void> {
    await tx.query(`UPDATE seats SET status = 'booked' WHERE event_id = $1 AND id = ANY($2)`, [eventId, seatIds]);
  }

  /**
   * Frees the seats. If somebody is waiting for a section, its seats become "releasing" instead.
   * Looking at the waitlist has to happen in this same statement, so this reads a table of the waitlist module.
   */
  async release(tx: Tx, eventId: string, seatIds: string[]): Promise<void> {
    await tx.query(
      `UPDATE seats s SET status = CASE WHEN EXISTS (
         SELECT 1 FROM waitlist_entries e
         WHERE e.event_id = s.event_id AND e.section = s.section AND e.status = 'waiting') THEN 'releasing' ELSE 'free' END
       WHERE s.event_id = $1 AND s.id = ANY($2)`,
      [eventId, seatIds],
    );
  }

  /** Nobody on the waitlist wants these seats, so everyone can buy them again. */
  async putReleasingSeatsOnSale(tx: Tx, { eventId, section }: Section): Promise<void> {
    await tx.query(
      `UPDATE seats SET status = 'free' WHERE event_id = $1 AND section = $2 AND status = 'releasing'`,
      [eventId, section],
    );
  }
}
