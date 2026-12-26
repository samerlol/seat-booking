import { Module } from '@nestjs/common';
import { DatabaseModule } from '../infrastructure/database/database.module';
import { QueueModule } from '../infrastructure/queue/queue.module';
import { RedisModule } from '../infrastructure/redis/redis.module';
import { EventsModule } from '../modules/events/events.module';
import { HoldsModule } from '../modules/holds/holds.module';
import { IdempotencyModule } from '../modules/idempotency/idempotency.module';
import { WaitlistModule } from '../modules/waitlist/waitlist.module';
import { JobProcessor } from './job.processor';
import { Sweep } from './sweep';

@Module({
  imports: [DatabaseModule, RedisModule, QueueModule, EventsModule, HoldsModule, WaitlistModule, IdempotencyModule],
  providers: [JobProcessor, Sweep],
})
export class WorkerModule {}
