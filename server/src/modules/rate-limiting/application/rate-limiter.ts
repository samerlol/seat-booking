import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { DomainError } from '../../../common/domain-error';
import { MAX_HOLD_REQUESTS, MAX_HOLD_REQUESTS_WITHOUT_REDIS, RATE_LIMIT_SECONDS } from '../../../config/rules';
import { REDIS } from '../../../infrastructure/redis/redis.module';
import { MemoryWindow } from '../infrastructure/memory-window';
import { peekTurn, takeTurn } from '../infrastructure/sliding-window';

const WINDOW_MS = RATE_LIMIT_SECONDS * 1000;

@Injectable()
export class RateLimiter {
  private readonly log = new Logger('RateLimit');
  private readonly memory = new MemoryWindow(WINDOW_MS);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Counts the request, or refuses it if the user has already sent 10 in the last minute (R8). */
  async countHoldRequest(userId: string, key?: string): Promise<void> {
    let waitMs: number;
    try {
      waitMs = await takeTurn(this.redis, userId, MAX_HOLD_REQUESTS, WINDOW_MS, key);
      this.memory.forgetOldNames(); // what is left from the last time without Redis
    } catch (error) {
      // Stopping all sales would be worse than a limit that is not exact for a while. Postgres still prevents
      // double booking.
      this.log.error(`Redis did not answer, so this API counts alone: ${error instanceof Error ? error.message : error}`);
      waitMs = this.memory.takeTurn(userId, MAX_HOLD_REQUESTS_WITHOUT_REDIS);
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
