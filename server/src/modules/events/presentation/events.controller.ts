import { Controller, Get, Inject, Param } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { eventNotFound } from '../../../common/domain-error';
import { UserId } from '../../../common/http/current-user.decorator';

@Controller('events/:eventId')
export class EventsController {
  constructor(@Inject(DataSource) private readonly db: DataSource) {}

  @Get()
  async event(@UserId() _userId: string, @Param('eventId') eventId: string) {
    const [event] = await this.db.query(
      `SELECT id, name, starts_at AS "startsAt", timezone,
              ARRAY(SELECT section FROM sections WHERE event_id = events.id ORDER BY section) AS sections
       FROM events WHERE id = $1`,
      [eventId],
    );
    if (!event) throw eventNotFound();
    return event;
  }

  @Get('seats')
  async seats(@UserId() userId: string, @Param('eventId') eventId: string) {
    const seats = await this.db.query(
      `SELECT s.id AS "seatId", s.section, s.row, s.number,
              CASE WHEN s.status = 'held' AND h.user_id = $2 AND h.expires_at > clock_timestamp() THEN 'mine'
                   WHEN s.status = 'releasing' THEN 'held'
                   ELSE s.status END AS status
       FROM seats s
       LEFT JOIN hold_seats hs ON hs.event_id = s.event_id AND hs.seat_id = s.id AND hs.live
       LEFT JOIN holds h ON h.id = hs.hold_id
       WHERE s.event_id = $1 ORDER BY s.section, s.row, s.number`,
      [eventId, userId],
    );
    if (seats.length === 0) throw eventNotFound();
    return seats;
  }
}
