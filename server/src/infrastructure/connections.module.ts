import { once } from 'node:events';
import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { readServiceConfig } from '../config/config';
import { databaseOptions } from './database/database-options';

export const REDIS = Symbol('REDIS');

function connectDatabase(): Promise<DataSource> {
  const { instance, databaseUrl } = readServiceConfig();
  return new DataSource(databaseOptions(instance, databaseUrl)).initialize();
}

async function connectRedis(): Promise<Redis> {
  const redis = new Redis(readServiceConfig().redisUrl, {
    // Fail at once when Redis is down, instead of keeping requests waiting for it to come back.
    enableOfflineQueue: false,
    commandTimeout: 250,
  });
  redis.on('error', (error) => new Logger('Redis').error(error.message || String(error)));
  // Wait for the first connection, so the first requests don't find Redis missing.
  // If Redis is down, start without it. It keeps trying to connect.
  await once(redis, 'ready').catch(() => {});
  return redis;
}

@Global()
@Module({
  providers: [
    { provide: DataSource, useFactory: connectDatabase },
    { provide: REDIS, useFactory: connectRedis },
  ],
  exports: [DataSource, REDIS],
})
export class ConnectionsModule implements OnApplicationShutdown {
  constructor(
    @Inject(DataSource) private readonly db: DataSource,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    this.redis.disconnect();
    await this.db.destroy();
  }
}
