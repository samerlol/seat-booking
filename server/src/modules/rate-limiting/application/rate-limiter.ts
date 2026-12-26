import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { DomainError } from '../../../common/domain-error';
import { MAX_HOLD_REQUESTS, RATE_LIMIT_SECONDS } from '../../../config/rules';
import { REDIS } from '../../../infrastructure/redis/redis.module';
import { peekTurn, takeTurn } from '../infrastructure/sliding-window';

const WINDOW_MS = RATE_LIMIT_SECONDS * 1000;

@Injectable()
export class RateLimiter {
  private readonly log = new Logger('RateLimit');

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Counts the request, or refuses it if the user has already sent 10 in the last minute (R8). */
  async countHoldRequest(userId: string, key?: string): Promise<void> {
    let waitMs: number;
    try {
      waitMs = await takeTurn(this.redis, userId, MAX_HOLD_REQUESTS, WINDOW_MS, key);
    } catch (error) {
      // Postgres still prevents double booking. Stopping all sales would be worse than losing the limit for a while.
      this.log.error(`Redis did not answer, so a hold request went on without the limit: ${error instanceof Error ? error.message : error}`);
      return;
    }
    if (waitMs > 0) throw rateLimited(waitMs);
  }

  /**
   * For a request with a key, before its transaction. Counts nothing and returns the refusal, or null if the
   * request may go on. If Redis doesn't answer it may go on too, because countHoldRequest still comes.
   */
  async peekHoldRequest(userId: string, key: string): Promise<DomainError | null> {
    const waitMs = await peekTurn(this.redis, userId, MAX_HOLD_REQUESTS, WINDOW_MS, key).catch(() => 0);
    return waitMs > 0 ? rateLimited(waitMs) : null;
  }
}

function rateLimited(waitMs: number): DomainError {
  const seconds = Math.ceil(waitMs / 1000);
  const message = `Too many hold requests. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
  return new DomainError('RATE_LIMITED', message, {}, seconds);
}
