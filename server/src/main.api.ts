import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConnectionsModule } from './infrastructure/connections.module';
import { readApiConfig } from './config/config';
import { ErrorFilter } from './common/errors';
import { EventsController } from './modules/events/presentation/events.controller';
import { HealthController } from './modules/health/presentation/health.controller';
import { HoldsController } from './modules/holds/presentation/holds.controller';
import { Jobs } from './infrastructure/queue/job-queue';
import { MeController } from './modules/account/presentation/account.controller';
import { WaitlistController } from './modules/waitlist/presentation/waitlist.controller';

@Module({ imports: [ConnectionsModule], controllers: [HealthController, EventsController, HoldsController, MeController, WaitlistController], providers: [Jobs] })
class ApiModule {}

async function start(): Promise<void> {
  const { instance, port } = readApiConfig();
  const app = await NestFactory.create(ApiModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  app.useGlobalFilters(new ErrorFilter());
  await app.listen(port);
  new Logger('Api').log(`API ready: ${instance}`);
}

void start();
