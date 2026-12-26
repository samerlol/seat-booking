import { Module } from '@nestjs/common';
import { DatabaseModule } from './infrastructure/database/database.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { MeController } from './modules/account/presentation/account.controller';
import { EventsController } from './modules/events/presentation/events.controller';
import { HealthController } from './modules/health/presentation/health.controller';
import { HoldsModule } from './modules/holds/holds.module';
import { HoldsController } from './modules/holds/presentation/holds.controller';
import { WaitlistController } from './modules/waitlist/presentation/waitlist.controller';

/** The controllers are listed here and not in their modules, because the worker uses the same modules without HTTP. */
@Module({
  imports: [DatabaseModule, RedisModule, QueueModule, HoldsModule],
  controllers: [HealthController, EventsController, HoldsController, MeController, WaitlistController],
})
export class ApiModule {}
