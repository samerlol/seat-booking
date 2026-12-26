import 'reflect-metadata';
import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { Background } from './background';
import { ConnectionsModule } from './connections.module';
import { Jobs } from './jobs';

@Module({ imports: [ConnectionsModule], providers: [Jobs, Background] })
class WorkerModule {}

async function start(): Promise<void> {
  const app = await NestFactory.createApplicationContext(WorkerModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  new Logger('Worker').log(`Worker ready: ${process.env.INSTANCE}`);
}

void start();
