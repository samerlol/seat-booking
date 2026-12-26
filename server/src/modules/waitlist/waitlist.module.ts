import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { HoldsModule } from '../holds/holds.module';
import { JoinWaitlistUseCase } from './application/join-waitlist.use-case';
import { LeaveWaitlistUseCase } from './application/leave-waitlist.use-case';
import { ServeWaitlistUseCase } from './application/serve-waitlist.use-case';
import { WaitlistRepository } from './infrastructure/waitlist.repository';

const useCases = [JoinWaitlistUseCase, LeaveWaitlistUseCase, ServeWaitlistUseCase];

@Module({
  imports: [EventsModule, HoldsModule],
  providers: [...useCases, WaitlistRepository],
  exports: useCases,
})
export class WaitlistModule {}
