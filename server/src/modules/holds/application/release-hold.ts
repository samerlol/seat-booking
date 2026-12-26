import { Inject, Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';
import type { Section } from '../../events/domain/section';
import { SeatRepository } from '../../events/infrastructure/seat.repository';
import { SectionRepository } from '../../events/infrastructure/section.repository';
import type { LockedHold } from '../domain/hold';
import { HoldRepository } from '../infrastructure/hold.repository';

/** What cancel and expire have in common. Runs in their transaction, after they locked everything. */
@Injectable()
export class ReleaseHold {
  constructor(
    @Inject(HoldRepository) private readonly holds: HoldRepository,
    @Inject(SeatRepository) private readonly seats: SeatRepository,
    @Inject(SectionRepository) private readonly sections: SectionRepository,
  ) {}

  /**
   * Frees the seats. If somebody is waiting for a section, its seats become "releasing" instead: users still see
   * them as held, until a worker has checked the waitlist. Returns the sections that need that check.
   */
  async release(tx: Tx, hold: LockedHold, status: 'cancelled' | 'expired'): Promise<Section[]> {
    await this.holds.markEnded(tx, hold.id, status);
    await this.seats.release(tx, hold.eventId, hold.seatIds);
    return this.sections.requestWaitlistCheck(tx, hold.eventId, hold.seatIds);
  }
}
