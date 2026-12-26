import { Module } from '@nestjs/common';
import { DatabaseModule } from './infrastructure/database/database.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { AccountModule } from './modules/account/account.module';
import { AccountController } from './modules/account/presentation/account.controller';
import { EventsModule } from './modules/events/events.module';
import { EventsController } from './modules/events/presentation/events.controller';
import { HealthController } from './modules/health/presentation/health.controller';
import { HoldsModule } from './modules/holds/holds.module';
import { HoldsController } from './modules/holds/presentation/holds.controller';
import { RulesController } from './modules/rules/presentation/rules.controller';
import { WaitlistController } from './modules/waitlist/presentation/waitlist.controller';
import { WaitlistModule } from './modules/waitlist/waitlist.module';

/** The controllers are listed here and not in their modules, because the worker uses the same modules without HTTP. */
@Module({
  imports: [DatabaseModule, RedisModule, QueueModule, EventsModule, HoldsModule, WaitlistModule, AccountModule],
  controllers: [HealthController, EventsController, HoldsController, AccountController, WaitlistController, RulesController],
})
export class ApiModule {}
