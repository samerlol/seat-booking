import { Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';

export interface EventDetails {
  id: string;
  name: string;
  startsAt: Date;
  timezone: string;
  sections: string[];
}

@Injectable()
export class EventRepository {
  async exists(tx: Tx, eventId: string): Promise<boolean> {
    const event = await tx.query(`SELECT 1 FROM events WHERE id = $1`, [eventId]);
    return event.length > 0;
  }

  async findDetails(tx: Tx, eventId: string): Promise<EventDetails | undefined> {
    const [event] = await tx.query(
      `SELECT id, name, starts_at AS "startsAt", timezone,
              ARRAY(SELECT section FROM sections WHERE event_id = events.id ORDER BY section) AS sections
       FROM events WHERE id = $1`,
      [eventId],
    );
    return event;
  }
}
