import { Injectable } from '@nestjs/common';
import type { Tx } from '../../../infrastructure/database/database';

const SEAT_IDS = `ARRAY(
  SELECT s.id FROM hold_seats hs JOIN seats s ON s.event_id = hs.event_id AND s.id = hs.seat_id
  WHERE hs.hold_id = h.id ORDER BY s.section, s.row, s.number) AS "seatIds"`;

export interface ActiveHold {
  holdId: string;
  seatIds: string[];
  expiresAt: Date;
  fromWaitlist: boolean;
}

export interface Booking {
  bookingId: string;
  seatIds: string[];
}

export interface WaitlistPlace {
  entryId: string;
  section: string;
  count: number;
  status: 'waiting' | 'offered';
  position: number | null;
  offer: { status: 'active' | 'expired'; expiresAt: string } | null;
}

/** Everything about one user. It reads the tables of the holds and waitlist modules, but never writes to them. */
@Injectable()
export class AccountRepository {
  async findActiveHold(tx: Tx, userId: string): Promise<ActiveHold | null> {
    const [activeHold = null] = await tx.query(
      `SELECT h.id AS "holdId", ${SEAT_IDS}, h.expires_at AS "expiresAt",
              h.waitlist_entry_id IS NOT NULL AS "fromWaitlist"
       FROM holds h WHERE h.user_id = $1 AND h.status = 'active' AND h.expires_at > clock_timestamp()
       ORDER BY h.created_at DESC LIMIT 1`,
      [userId],
    );
    return activeHold;
  }

  findBookings(tx: Tx, userId: string): Promise<Booking[]> {
    return tx.query(
      `SELECT b.id AS "bookingId", ${SEAT_IDS}
       FROM bookings b JOIN holds h ON h.id = b.hold_id WHERE h.user_id = $1 ORDER BY b.created_at`,
      [userId],
    );
  }

  /**
   * Waiting entries, and offered ones while the offer is open. An expired offer stays in the list until the
   * user joins that section again, so the page can say that it expired.
   */
  findWaitlist(tx: Tx, userId: string): Promise<WaitlistPlace[]> {
    return tx.query(
      `SELECT e.id AS "entryId", e.section, e.count, e.status,
              CASE e.status WHEN 'waiting' THEN (
                SELECT count(*)::int FROM waitlist_entries w
                WHERE w.event_id = e.event_id AND w.section = e.section AND w.status = 'waiting' AND w.seq <= e.seq
              ) END AS position,
              CASE e.status WHEN 'offered' THEN json_build_object(
                'status', CASE WHEN h.status = 'active' AND h.expires_at > clock_timestamp() THEN 'active' ELSE 'expired' END,
                'expiresAt', to_char(h.expires_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')
              ) END AS offer
       FROM waitlist_entries e LEFT JOIN holds h ON h.waitlist_entry_id = e.id
       WHERE e.user_id = $1 AND (e.status = 'waiting' OR (h.status IN ('active', 'expired') AND NOT EXISTS (
         SELECT 1 FROM waitlist_entries later
         WHERE later.event_id = e.event_id AND later.user_id = e.user_id
           AND later.section = e.section AND later.seq > e.seq)))
       ORDER BY e.seq`,
      [userId],
    );
  }

  /** The page counts down with this time, because the clock of the user's computer can be wrong. */
  async readClock(tx: Tx): Promise<Date> {
    const [clock] = await tx.query(`SELECT clock_timestamp() AS now`);
    return clock.now;
  }
}
