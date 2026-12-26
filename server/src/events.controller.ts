import { Controller, Get, Inject, Param } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { eventNotFound } from './errors';
import { UserId } from './user-id';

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
  async seats(@UserId() _userId: string, @Param('eventId') eventId: string) {
    const seats = await this.db.query(
      `SELECT id AS "seatId", section, row, number,
              CASE status WHEN 'releasing' THEN 'held' ELSE status END AS status
       FROM seats WHERE event_id = $1 ORDER BY section, row, number`,
      [eventId],
    );
    if (seats.length === 0) throw eventNotFound();
    return seats;
  }
}
