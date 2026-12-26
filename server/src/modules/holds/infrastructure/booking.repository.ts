import { Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';

@Injectable()
export class BookingRepository {
  /** Returns the id of the new booking. */
  async insertBooking(tx: Tx, holdId: string): Promise<string> {
    const [booking] = await tx.query(`INSERT INTO bookings (hold_id) VALUES ($1) RETURNING id`, [holdId]);
    return booking.id;
  }
}
