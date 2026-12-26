import { Module } from '@nestjs/common';
import { EventsModule } from '../events/events.module';
import { IdempotencyModule } from '../idempotency/idempotency.module';
import { RateLimitingModule } from '../rate-limiting/rate-limiting.module';
import { CancelHoldUseCase } from './application/cancel-hold.use-case';
import { ConfirmHoldUseCase } from './application/confirm-hold.use-case';
import { CreateHoldUseCase } from './application/create-hold.use-case';
import { EarlyLimit } from './application/early-limit';
import { ExpireHoldUseCase } from './application/expire-hold.use-case';
import { ReleaseHold } from './application/release-hold';
import { BookingRepository } from './infrastructure/booking.repository';
import { HoldRepository } from './infrastructure/hold.repository';

const useCases = [CreateHoldUseCase, ConfirmHoldUseCase, CancelHoldUseCase, ExpireHoldUseCase];

@Module({
  imports: [EventsModule, IdempotencyModule, RateLimitingModule],
  providers: [...useCases, EarlyLimit, ReleaseHold, HoldRepository, BookingRepository],
  exports: [...useCases, HoldRepository],
})
export class HoldsModule {}
