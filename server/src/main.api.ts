import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { ApiModule } from './api.module';
import { ErrorFilter } from './common/http/error.filter';
import { readApiConfig } from './config/config';

async function start(): Promise<void> {
  const { instance, port } = readApiConfig();
  const app = await NestFactory.create(ApiModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  app.useGlobalFilters(new ErrorFilter());
  await app.listen(port);
  new Logger('Api').log(`API ready: ${instance}`);
}

void start();
