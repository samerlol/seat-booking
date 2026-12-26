import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { DomainError } from '../../../common/domain-error';
import { MAX_HOLD_REQUESTS, RATE_LIMIT_SECONDS } from '../../../config/rules';
import { REDIS } from '../../../infrastructure/redis/redis.module';
import { takeTurn } from '../infrastructure/sliding-window';

@Injectable()
export class RateLimiter {
  private readonly log = new Logger('RateLimit');

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Refuses the request if the user has already sent 10 in the last minute (R8). */
  async checkHoldRequest(userId: string): Promise<void> {
    let waitMs: number;
    try {
      waitMs = await takeTurn(this.redis, userId, MAX_HOLD_REQUESTS, RATE_LIMIT_SECONDS * 1000);
    } catch (error) {
      // Postgres still prevents double booking. Stopping all sales would be worse than losing the limit for a while.
      this.log.error(`Redis did not answer, so a hold request went on without the limit: ${error instanceof Error ? error.message : error}`);
      return;
    }
    if (waitMs > 0) throw rateLimited(Math.ceil(waitMs / 1000));
  }
}

const rateLimited = (seconds: number) =>
  new DomainError(
    'RATE_LIMITED',
    `Too many hold requests. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`,
    {},
    seconds,
  );
