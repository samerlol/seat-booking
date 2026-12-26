import { Controller, Get, Inject } from '@nestjs/common';
import { eventNotFound } from '../../../common/domain-error';
import { UserId } from '../../../common/http/current-user.decorator';
import { EventId } from '../../../common/http/event-id.decorator';
import { Database } from '../../../infrastructure/database/database';
import { EventRepository, type EventDetails } from '../infrastructure/event.repository';
import { SeatRepository } from '../infrastructure/seat.repository';
import type { SeatOnMap } from '../domain/seat';

/** Only reads, one statement each, so there is no use case in between. */
@Controller('events/:eventId')
export class EventsController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(EventRepository) private readonly events: EventRepository,
    @Inject(SeatRepository) private readonly seats: SeatRepository,
  ) {}

  @Get()
  async event(@UserId() _userId: string, @EventId() eventId: string): Promise<EventDetails> {
    const event = await this.events.findDetails(this.db, eventId);
    if (!event) throw eventNotFound();
    return event;
  }

  @Get('seats')
  async seatMap(@UserId() userId: string, @EventId() eventId: string): Promise<SeatOnMap[]> {
    const seats = await this.seats.findSeatMap(this.db, eventId, userId);
    if (seats.length === 0) throw eventNotFound();
    return seats;
  }
}
