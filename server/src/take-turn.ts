import type Redis from 'ioredis';

/**
 * Redis runs a script as one step, so two APIs can never both take the last place.
 * It keeps the times of the user's last accepted requests, newest first. A new one is allowed if the
 * 10th newest is at least a minute old. Then no 60 seconds can ever contain more than 10.
 * The time comes from Redis, so it doesn't matter if the clocks of the APIs differ.
 */
const SCRIPT = `
  local limit, window = tonumber(ARGV[1]), tonumber(ARGV[2])
  local time = redis.call('TIME')
  local now = time[1] * 1000 + math.floor(time[2] / 1000)

  local oldest = redis.call('LINDEX', KEYS[1], limit - 1)
  if oldest and now - oldest < window then
    return oldest + window - now
  end

  redis.call('LPUSH', KEYS[1], now)
  redis.call('LTRIM', KEYS[1], 0, limit - 1)
  redis.call('PEXPIRE', KEYS[1], window)
  return 0
`;

/** Counts one request of the user. Returns 0 if it is allowed, or how many milliseconds the user must wait. */
export async function takeTurn(redis: Redis, userId: string, limit: number, windowMs: number): Promise<number> {
  return Number(await redis.eval(SCRIPT, 1, `hold-requests:${userId}`, limit, windowMs));
}
