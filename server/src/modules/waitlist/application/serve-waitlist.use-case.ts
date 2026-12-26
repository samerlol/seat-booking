import { Inject, Injectable } from '@nestjs/common';
import { Database } from '../../../infrastructure/database/database';
import { Jobs } from '../../../infrastructure/queue/job-queue';
import type { Section } from '../../events/domain/section';
import { SeatRepository } from '../../events/infrastructure/seat.repository';
import { SectionRepository } from '../../events/infrastructure/section.repository';
import { ExpireHoldUseCase } from '../../holds/application/expire-hold.use-case';
import { HoldRepository } from '../../holds/infrastructure/hold.repository';
import { pickSeats } from '../domain/pick-seats';
import { WaitlistRepository } from '../infrastructure/waitlist.repository';

@Injectable()
export class ServeWaitlistUseCase {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(ExpireHoldUseCase) private readonly expireHold: ExpireHoldUseCase,
    @Inject(SectionRepository) private readonly sections: SectionRepository,
    @Inject(SeatRepository) private readonly seats: SeatRepository,
    @Inject(HoldRepository) private readonly holds: HoldRepository,
    @Inject(WaitlistRepository) private readonly waitlist: WaitlistRepository,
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

  /** A hold is over at its expiry time. Its owner must not lose a turn because no worker has noticed yet. */
  private async expireOverdueHoldsOfWaitingUsers(section: Section): Promise<void> {
    const holdIds = await this.waitlist.findOverdueHoldIdsOfWaitingUsers(this.db, section);
    for (const holdId of holdIds) await this.expireHold.execute(holdId);
  }

  /**
   * One transaction, one offer. With several offers in one transaction, two workers serving the same people
   * in different sections could block each other.
   * Returns the id of the new hold, or null when the section is done.
   */
  private makeOneOffer(section: Section): Promise<string | null> {
    return this.db.transaction(async (tx) => {
      // 1. Lock. Only one worker at a time serves a section, and no seats can be released here until we commit.
      // Otherwise step 3 could finish the check just after a release had asked for a new one.
      if (!(await this.sections.lockNeedsCheckForUpdate(tx, section))) return null; // another worker finished it
      const seats = await this.seats.lockOfferableSeatsForUpdate(tx, section);

      // 2. Find the first person who fits. Almost always that is the first one we read. If a whole group left or got
      // another hold just now, reading again finds the people behind them.
      for (;;) {
        const entries = await this.waitlist.findEntriesThatFit(tx, section, seats.length);
        if (entries.length === 0) break;
        for (const entry of entries) {
          if (!(await this.waitlist.lockWaitingEntryForUpdate(tx, entry.id))) continue; // left the waitlist just now
          const hold = await this.holds.insertActiveHold(tx, section.eventId, entry.userId, entry.id);
          if (!hold) continue; // got another hold just now

          await this.waitlist.markOffered(tx, entry.id);
          const seatIds = pickSeats(seats, entry.count);
          await this.holds.insertHoldSeats(tx, hold.id, section.eventId, seatIds);
          await this.seats.markHeld(tx, section.eventId, seatIds);
          return hold.id;
        }
      }

      // 3. Nobody fits. The seats go back on sale and the section is done.
      await this.seats.putReleasingSeatsOnSale(tx, section);
      await this.sections.finishWaitlistCheck(tx, section);
      return null;
    });
  }
}
