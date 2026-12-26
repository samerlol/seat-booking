import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { HoldsModule } from '../holds/holds.module';
import { ServeWaitlist } from './application/serve-waitlist';

@Module({ imports: [EventsModule, HoldsModule], providers: [ServeWaitlist], exports: [ServeWaitlist] })
export class WaitlistModule {}
