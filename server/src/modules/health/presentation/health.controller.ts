import { setTimeout as wait } from 'node:timers/promises';
import { Controller, Get, Inject } from '@nestjs/common';
import type Redis from 'ioredis';
import { readServiceConfig } from '../../../config/config';
import { Database } from '../../../infrastructure/database/database';
import { REDIS } from '../../../infrastructure/redis/redis.module';

type Status = 'up' | 'down';

/** "down" means that the service failed or gave no answer within a second. */
function check(answer: Promise<unknown>): Promise<Status> {
  return Promise.race([
    answer.then(
      () => 'up' as const,
      () => 'down' as const,
    ),
    wait(1_000, 'down' as const, { ref: false }),
  ]);
}

@Controller('health')
export class HealthController {
  private readonly instance = readServiceConfig().instance;

  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(REDIS) private readonly redis: Redis,
  ) {}

  @Get()
  async health() {
    const [database, redis] = await Promise.all([check(this.db.query('SELECT 1')), check(this.redis.ping())]);
    return { database, redis, instance: this.instance };
  }
}
