import { Inject, Injectable } from '@nestjs/common';
import { Database } from '../../../infrastructure/database/database';
import { Jobs } from '../../../infrastructure/queue/job-queue';
import type { Section } from '../../events/domain/section';
import { SeatRepository } from '../../events/infrastructure/seat.repository';
import { ExpireHoldUseCase } from '../../holds/application/expire-hold.use-case';
import { HoldRepository } from '../../holds/infrastructure/hold.repository';
import { pickSeats, type SeatPosition } from '../domain/pick-seats';

@Injectable()
export class ServeWaitlist {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(ExpireHoldUseCase) private readonly expireHold: ExpireHoldUseCase,
    @Inject(HoldRepository) private readonly holds: HoldRepository,
    @Inject(SeatRepository) private readonly seats: SeatRepository,
    @Inject(Jobs) private readonly jobs: Jobs,
  ) {}

  /**
   * Gives a section's released seats to the people waiting for it, in the order they joined, until nobody
   * fits (R7). `needs_check` stays true until then. If a worker crashes halfway, another one continues.
   */
  async execute(section: Section): Promise<void> {
    for (;;) {
      await this.expireOverdueHoldsOfWaitingUsers(section);
      const holdId = await this.makeOneOffer(section);
      if (!holdId) return;
      this.jobs.expireHoldLater(holdId);
    }
  }

  /**
   * One transaction, one offer. With several offers in one transaction, two workers serving the same people
   * in different sections could block each other.
   * Returns the id of the new hold, or null when the section is done.
   */
  private makeOneOffer({ eventId, section }: Section): Promise<string | null> {
    return this.db.transaction(async (tx) => {
      // 1. Lock. Only one worker at a time serves a section, and no seats can be released here until we commit.
      // Otherwise step 3 could clear needs_check just after a release had set it.
      const [state] = await tx.query(
        `SELECT needs_check FROM sections WHERE event_id = $1 AND section = $2 FOR UPDATE`,
        [eventId, section],
      );
      if (!state?.needs_check) return null; // another worker finished it
      const seats: SeatPosition[] = await tx.query(
        `SELECT id, row, number FROM seats
         WHERE event_id = $1 AND section = $2 AND status IN ('free', 'releasing') ORDER BY id FOR UPDATE`,
        [eventId, section],
      );

      // 2. Find the first person who fits. People with an active hold keep their place for next time (R2).
      const entries: { id: string; user_id: string; count: number }[] = await tx.query(
        `SELECT id, user_id, count FROM waitlist_entries e
         WHERE event_id = $1 AND section = $2 AND status = 'waiting' AND count <= $3
           AND NOT EXISTS (
             SELECT 1 FROM holds h WHERE h.event_id = e.event_id AND h.user_id = e.user_id AND h.status = 'active')
         ORDER BY seq`,
        [eventId, section, seats.length],
      );
      for (const entry of entries) {
        const [waiting] = await tx.query(
          `SELECT 1 FROM waitlist_entries WHERE id = $1 AND status = 'waiting' FOR UPDATE`,
          [entry.id],
        );
        if (!waiting) continue; // left the waitlist just now
        const hold = await this.holds.insertActiveHold(tx, eventId, entry.user_id, entry.id);
        if (!hold) continue; // got another hold just now

        await tx.query(`UPDATE waitlist_entries SET status = 'offered' WHERE id = $1`, [entry.id]);
        const seatIds = pickSeats(seats, entry.count);
        await this.holds.insertHoldSeats(tx, hold.id, eventId, seatIds);
        await this.seats.markHeld(tx, eventId, seatIds);
        return hold.id;
      }

      // 3. Nobody fits. The seats go back on sale and the section is done.
      await tx.query(
        `UPDATE seats SET status = 'free' WHERE event_id = $1 AND section = $2 AND status = 'releasing'`,
        [eventId, section],
      );
      await tx.query(`UPDATE sections SET needs_check = false WHERE event_id = $1 AND section = $2`, [eventId, section]);
      return null;
    });
  }

  /** A hold is over at its expiry time. Its owner must not lose a turn because no worker has noticed yet. */
  private async expireOverdueHoldsOfWaitingUsers({ eventId, section }: Section): Promise<void> {
    const holds: { id: string }[] = await this.db.query(
      `SELECT h.id FROM waitlist_entries e JOIN holds h ON h.event_id = e.event_id AND h.user_id = e.user_id
       WHERE e.event_id = $1 AND e.section = $2 AND e.status = 'waiting'
         AND h.status = 'active' AND h.expires_at <= clock_timestamp()`,
      [eventId, section],
    );
    for (const { id } of holds) await this.expireHold.execute(id);
  }
}
