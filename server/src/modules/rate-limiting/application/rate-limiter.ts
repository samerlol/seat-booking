import { Inject, Injectable, Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { DomainError } from '../../../common/domain-error';
import {
  MAX_CONFIRM_REQUESTS,
  MAX_HOLD_REQUESTS,
  MAX_HOLD_REQUESTS_WITHOUT_REDIS,
  MAX_JOIN_REQUESTS,
  RATE_LIMIT_SECONDS,
} from '../../../config/rules';
import { REDIS } from '../../../infrastructure/redis/redis.module';
import { MemoryWindow } from '../infrastructure/memory-window';
import { peekTurn, takeTurn } from '../infrastructure/sliding-window';

const WINDOW_MS = RATE_LIMIT_SECONDS * 1000;

/**
 * Each action has its own count. With one count for all, too many hold requests could stop someone from confirming.
 * `name` is the beginning of the key in Redis. Without Redis, each API counts alone up to `alone`.
 */
const LIMITS = {
  hold: { name: 'hold-requests', max: MAX_HOLD_REQUESTS, alone: MAX_HOLD_REQUESTS_WITHOUT_REDIS, what: 'hold requests' },
  join: { name: 'join-requests', max: MAX_JOIN_REQUESTS, alone: MAX_JOIN_REQUESTS, what: 'waitlist requests' },
  confirm: { name: 'confirm-requests', max: MAX_CONFIRM_REQUESTS, alone: MAX_CONFIRM_REQUESTS, what: 'confirm requests' },
};
export type LimitedAction = keyof typeof LIMITS;

@Injectable()
export class RateLimiter {
  private readonly log = new Logger('RateLimit');
  private readonly memory = new MemoryWindow(WINDOW_MS);

  constructor(@Inject(REDIS) private readonly redis: Redis) {}

  /** Counts the request, or refuses it if the user has already sent too many in the last minute (R8). */
  async count(action: LimitedAction, userId: string, key?: string): Promise<void> {
    const { name, max, alone } = LIMITS[action];
    let waitMs: number;
    try {
      waitMs = await takeTurn(this.redis, `${name}:${userId}`, max, WINDOW_MS, key);
      this.memory.forgetOldNames(); // what is left from the last time without Redis
    } catch (error) {
      // Stopping all sales would be worse than a limit that is not exact for a while. Postgres still prevents
      // double booking.
      this.log.error(`Redis did not answer, so this API counts alone: ${error instanceof Error ? error.message : error}`);
      waitMs = this.memory.takeTurn(`${name}:${userId}`, alone);
    }
    if (waitMs > 0) throw rateLimited(action, waitMs);
  }

  /**
   * For a request with a key, before its transaction. Counts nothing and returns the refusal, or null if the
   * request may go on. If Redis doesn't answer it may go on too, because count() still comes.
   */
  async peek(action: LimitedAction, userId: string, key: string): Promise<DomainError | null> {
    const { name, max } = LIMITS[action];
    const waitMs = await peekTurn(this.redis, `${name}:${userId}`, max, WINDOW_MS, key).catch(() => 0);
    return waitMs > 0 ? rateLimited(action, waitMs) : null;
  }
}

function rateLimited(action: LimitedAction, waitMs: number): DomainError {
  const seconds = Math.ceil(waitMs / 1000);
  const message = `Too many ${LIMITS[action].what}. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`;
  return new DomainError('RATE_LIMITED', message, {}, seconds);
}
