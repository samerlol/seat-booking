import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConnectionsModule } from './connections.module';
import { ErrorFilter } from './errors';
import { EventsController } from './events.controller';
import { HealthController } from './health.controller';
import { HoldsController } from './holds.controller';
import { Jobs } from './jobs';
import { MeController } from './me.controller';
import { WaitlistController } from './waitlist.controller';

@Module({ imports: [ConnectionsModule], controllers: [HealthController, EventsController, HoldsController, MeController, WaitlistController], providers: [Jobs] })
class ApiModule {}

async function start(): Promise<void> {
  const app = await NestFactory.create(ApiModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  app.useGlobalFilters(new ErrorFilter());
  await app.listen(process.env.PORT ?? 3000);
  new Logger('Api').log(`API ready: ${process.env.INSTANCE}`);
}

void start();
