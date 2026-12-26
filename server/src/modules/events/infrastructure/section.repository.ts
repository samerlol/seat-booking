import { Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';
import type { Section } from '../domain/section';

/** The row of a section is also the lock for its waitlist. */
@Injectable()
export class SectionRepository {
  /** Asks for a waitlist check wherever one of these seats is "releasing". Returns those sections. */
  async requestWaitlistCheck(tx: Tx, eventId: string, seatIds: string[]): Promise<Section[]> {
    const [sections] = await tx.query(
      `UPDATE sections SET needs_check = true WHERE event_id = $1 AND section IN (
         SELECT section FROM seats WHERE event_id = $1 AND id = ANY($2) AND status = 'releasing')
       RETURNING event_id AS "eventId", section`,
      [eventId, seatIds],
    );
    return sections;
  }
}
