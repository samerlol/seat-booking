import { Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';
import type { SeatStatus } from '../domain/seat';

/** Every status is written out in the SQL, because the partial indexes and the reader need to see it. */
@Injectable()
export class SeatRepository {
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
}
