import { Module } from '@nestjs/common';
import { EventRepository } from './infrastructure/event.repository';
import { SeatRepository } from './infrastructure/seat.repository';
import { SectionRepository } from './infrastructure/section.repository';

const repositories = [EventRepository, SeatRepository, SectionRepository];

@Module({ providers: repositories, exports: repositories })
export class EventsModule {}
