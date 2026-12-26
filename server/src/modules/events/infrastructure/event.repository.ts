import { Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';

@Injectable()
export class EventRepository {
  async exists(tx: Tx, eventId: string): Promise<boolean> {
    const event = await tx.query(`SELECT 1 FROM events WHERE id = $1`, [eventId]);
    return event.length > 0;
  }
}
