import 'reflect-metadata';
import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { ApiModule } from './api.module';
import { ErrorFilter } from './common/http/error.filter';
import { readApiConfig } from './config/config';

async function start(): Promise<void> {
  const { instance, port } = readApiConfig();
  const app = await NestFactory.create<NestExpressApplication>(ApiModule, { logger: ['log', 'warn', 'error'] });
  app.enableShutdownHooks();
  // The user's address is in X-Forwarded-For, written by nginx. Believe it only from a caller in a private network.
  app.set('trust proxy', 'uniquelocal');
  app.useGlobalFilters(new ErrorFilter());
  await app.listen(port);
  new Logger('Api').log(`API ready: ${instance}`);
}

void start();
