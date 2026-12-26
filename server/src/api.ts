import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ConnectionsModule } from './connections.module';
import { HealthController } from './health.controller';

@Module({ imports: [ConnectionsModule], controllers: [HealthController] })
class ApiModule {}

async function start(): Promise<void> {
  const app = await NestFactory.create(ApiModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  await app.listen(process.env.PORT ?? 3000);
  new Logger('Api').log(`API ready: ${process.env.INSTANCE}`);
}

void start();
