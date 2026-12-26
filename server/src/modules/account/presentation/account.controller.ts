import { Controller, Get, Inject } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UserId } from '../../../common/http/current-user.decorator';

const SEAT_IDS = `ARRAY(
  SELECT s.id FROM hold_seats hs JOIN seats s ON s.event_id = hs.event_id AND s.id = hs.seat_id
  WHERE hs.hold_id = h.id ORDER BY s.section, s.row, s.number) AS "seatIds"`;

@Controller('me')
export class MeController {
  constructor(@Inject(DataSource) private readonly db: DataSource) {}

  @Get()
  me(@UserId() userId: string) {
    // One snapshot for all the queries. Otherwise a hold confirmed in between could be missing from both lists.
    return this.db.transaction('REPEATABLE READ', async (tx) => {
      const [activeHold = null] = await tx.query(
        `SELECT h.id AS "holdId", ${SEAT_IDS}, h.expires_at AS "expiresAt",
                h.waitlist_entry_id IS NOT NULL AS "fromWaitlist"
         FROM holds h WHERE h.user_id = $1 AND h.status = 'active' AND h.expires_at > clock_timestamp()
         ORDER BY h.created_at DESC LIMIT 1`,
        [userId],
      );
      const bookings = await tx.query(
        `SELECT b.id AS "bookingId", ${SEAT_IDS}
         FROM bookings b JOIN holds h ON h.id = b.hold_id WHERE h.user_id = $1 ORDER BY b.created_at`,
        [userId],
      );
      // Waiting entries, and offered ones while the offer is open. An expired offer stays in the list until the
      // user joins that section again, so the page can say that it expired.
      const waitlist = await tx.query(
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
      const [clock] = await tx.query(`SELECT clock_timestamp() AS now`);
      return { activeHold, bookings, waitlist, serverTime: clock.now };
    });
  }
}
