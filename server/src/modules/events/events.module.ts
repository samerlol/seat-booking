import { Module } from '@nestjs/common';
import { SeatMapService } from './application/seat-map.service';
import { EventRepository } from './infrastructure/event.repository';
import { SeatRepository } from './infrastructure/seat.repository';
import { SectionRepository } from './infrastructure/section.repository';

const repositories = [EventRepository, SeatRepository, SectionRepository];

@Module({ providers: [...repositories, SeatMapService], exports: [...repositories, SeatMapService] })
export class EventsModule {}
