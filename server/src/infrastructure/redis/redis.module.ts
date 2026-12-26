import { once } from 'node:events';
import { Global, Inject, Logger, Module, type OnApplicationShutdown } from '@nestjs/common';
import Redis from 'ioredis';
import { readServiceConfig } from '../../config/config';

export const REDIS = Symbol('REDIS');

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
  providers: [{ provide: REDIS, useFactory: connectRedis }],
  exports: [REDIS],
})
export class RedisModule implements OnApplicationShutdown {
  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  onApplicationShutdown(): void {
    this.redis.disconnect();
  }
}
