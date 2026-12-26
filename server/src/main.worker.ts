import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Background } from './worker/background';
import { DatabaseModule } from './infrastructure/database/database.module';
import { QueueModule } from './infrastructure/queue/queue.module';
import { RedisModule } from './infrastructure/redis/redis.module';
import { HoldsModule } from './modules/holds/holds.module';
import { WaitlistModule } from './modules/waitlist/waitlist.module';

@Module({
  imports: [DatabaseModule, RedisModule, QueueModule, HoldsModule, WaitlistModule],
  providers: [Background],
})
class WorkerModule {}

async function start(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  new Logger('Worker').log(`Worker ready: ${process.env.INSTANCE}`);
}

void start();
