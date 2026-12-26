import type Redis from 'ioredis';

/**
 * Redis runs a script as one step, so two APIs can never both take the last place.
 * It keeps the times of the user's last accepted requests, newest first. A new one is allowed if the
 * 10th newest is at least a minute old. Then no 60 seconds can ever contain more than 10.
 * The time comes from Redis, so it doesn't matter if the clocks of the APIs differ.
 * Each entry is the time and then the Idempotency-Key of the request, which can be empty.
 */
const LOOK = `
  local limit, window, key = tonumber(ARGV[1]), tonumber(ARGV[2]), ARGV[3]
  local time = redis.call('TIME')
  local now = time[1] * 1000 + math.floor(time[2] / 1000)

  local wait = 0
  local oldest = redis.call('LINDEX', KEYS[1], limit - 1)
  if oldest then
    wait = math.max(0, string.match(oldest, '^%d+') + window - now)
  end
`;

const TAKE = `${LOOK}
  if wait == 0 then
    redis.call('LPUSH', KEYS[1], string.format('%.0f ', now) .. key)
    redis.call('LTRIM', KEYS[1], 0, limit - 1)
    redis.call('PEXPIRE', KEYS[1], window)
  end
  return wait
`;

const PEEK = `${LOOK}
  if wait > 0 then
    for _, entry in ipairs(redis.call('LRANGE', KEYS[1], 0, limit - 1)) do
      if string.match(entry, '^%d+ (.*)$') == key then return 0 end
    end
  end
  return wait
`;

/** Counts one request of the user. Returns 0 if it is allowed, or how many milliseconds the user must wait. */
export async function takeTurn(redis: Redis, userId: string, limit: number, windowMs: number, key = ''): Promise<number> {
  return Number(await redis.eval(TAKE, 1, `hold-requests:${userId}`, limit, windowMs, key));
}

/**
 * Like takeTurn, but it counts nothing. It also returns 0 if a request with the same key was accepted within the
 * window: that one may still be running, and its repeat must get the same answer.
 */
export async function peekTurn(redis: Redis, userId: string, limit: number, windowMs: number, key: string): Promise<number> {
  return Number(await redis.eval(PEEK, 1, `hold-requests:${userId}`, limit, windowMs, key));
}
