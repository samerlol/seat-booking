import { once } from 'node:events';
import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import Redis from 'ioredis';
import { DataSource } from 'typeorm';
import { databaseOptions } from './database/database-options';

export const REDIS = Symbol('REDIS');

async function connectRedis(): Promise<Redis> {
  const redis = new Redis(process.env.REDIS_URL!, {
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
    { provide: DataSource, useFactory: () => new DataSource(databaseOptions(process.env.INSTANCE!)).initialize() },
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
