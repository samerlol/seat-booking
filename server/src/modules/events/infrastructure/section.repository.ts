import { Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';
import type { Section } from '../domain/section';

/** The row of a section is also the lock for its waitlist. */
@Injectable()
export class SectionRepository {
  /** Returns false if the section does not exist. */
  async lockSectionForUpdate(tx: Tx, { eventId, section }: Section): Promise<boolean> {
    const [locked] = await tx.query(`SELECT 1 FROM sections WHERE event_id = $1 AND section = $2 FOR UPDATE`, [
      eventId,
      section,
    ]);
    return locked !== undefined;
  }

  /** Locks the section and says whether its waitlist still has to be checked. */
  async lockNeedsCheckForUpdate(tx: Tx, { eventId, section }: Section): Promise<boolean> {
    const [state] = await tx.query(
      `SELECT needs_check FROM sections WHERE event_id = $1 AND section = $2 FOR UPDATE`,
      [eventId, section],
    );
    return state?.needs_check ?? false;
  }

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

  /** Every section that still needs a waitlist check, for the sweep. */
  findSectionsToCheck(tx: Tx): Promise<Section[]> {
    return tx.query(`SELECT event_id AS "eventId", section FROM sections WHERE needs_check`);
  }

  async finishWaitlistCheck(tx: Tx, { eventId, section }: Section): Promise<void> {
    await tx.query(`UPDATE sections SET needs_check = false WHERE event_id = $1 AND section = $2`, [eventId, section]);
  }
}
