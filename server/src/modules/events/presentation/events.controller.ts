import { Controller, Get, Inject } from '@nestjs/common';
import { eventNotFound } from '../../../common/domain-error';
import { UserId } from '../../../common/http/current-user.decorator';
import { EventId } from '../../../common/http/event-id.decorator';
import { Database } from '../../../infrastructure/database/database';
import { EventRepository, type EventDetails } from '../infrastructure/event.repository';
import { SeatMapService } from '../application/seat-map.service';
import type { SeatOnMap } from '../domain/seat';

@Controller('events/:eventId')
export class EventsController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(EventRepository) private readonly events: EventRepository,
    @Inject(SeatMapService) private readonly seatMaps: SeatMapService,
  ) {}

  @Get()
  async event(@UserId() _userId: string, @EventId() eventId: string): Promise<EventDetails> {
    const event = await this.events.findDetails(this.db, eventId);
    if (!event) throw eventNotFound();
    return event;
  }

  @Get('seats')
  seatMap(@UserId() userId: string, @EventId() eventId: string): Promise<SeatOnMap[]> {
    return this.seatMaps.getSeatMap(eventId, userId);
  }
}
