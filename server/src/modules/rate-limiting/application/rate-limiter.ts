import { Logger } from '@nestjs/common';
import type Redis from 'ioredis';
import { ApiError } from '../../../common/errors';
import { MAX_HOLD_REQUESTS, RATE_LIMIT_SECONDS } from '../../../config/rules';
import { takeTurn } from '../infrastructure/sliding-window';

const log = new Logger('RateLimit');

/** Refuses the request if the user has already sent 10 in the last minute (R8). */
export async function checkRateLimit(redis: Redis, userId: string): Promise<void> {
  let waitMs: number;
  try {
    waitMs = await takeTurn(redis, userId, MAX_HOLD_REQUESTS, RATE_LIMIT_SECONDS * 1000);
  } catch (error) {
    // Postgres still prevents double booking. Stopping all sales would be worse than losing the limit for a while.
    log.error(`Redis did not answer, so a hold request went on without the limit: ${error instanceof Error ? error.message : error}`);
    return;
  }
  if (waitMs > 0) throw rateLimited(Math.ceil(waitMs / 1000));
}

const rateLimited = (seconds: number) =>
  new ApiError(
    429,
    'RATE_LIMITED',
    `Too many hold requests. Try again in ${seconds} ${seconds === 1 ? 'second' : 'seconds'}`,
    {},
    { 'Retry-After': String(seconds) },
  );
