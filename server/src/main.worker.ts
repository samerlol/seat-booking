import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { readServiceConfig } from './config/config';
import { WorkerModule } from './worker/worker.module';

async function start(): Promise<void> {
  const { instance } = readServiceConfig();
  const app = await NestFactory.createApplicationContext(WorkerModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  new Logger('Worker').log(`Worker ready: ${instance}`);
}

void start();
