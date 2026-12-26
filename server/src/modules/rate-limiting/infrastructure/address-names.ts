import type Redis from 'ioredis';

/**
 * Redis runs a script as one step, so two APIs can never both take the last place.
 * It keeps the names of one address, sorted by the time of their last request. A name that is already there may
 * always go on. Its time is renewed, so it keeps its place for as long as a hold from this request can live.
 */
const TAKE_PLACE = `
  local limit, window, name = tonumber(ARGV[1]), tonumber(ARGV[2]), ARGV[3]
  local time = redis.call('TIME')
  local now = time[1] * 1000 + math.floor(time[2] / 1000)

  redis.call('ZREMRANGEBYSCORE', KEYS[1], '-inf', now - window)
  if not redis.call('ZSCORE', KEYS[1], name) and redis.call('ZCARD', KEYS[1]) >= limit then
    local oldest = redis.call('ZRANGE', KEYS[1], 0, 0, 'WITHSCORES')
    return oldest[2] + window - now
  end
  redis.call('ZADD', KEYS[1], now, name)
  redis.call('PEXPIRE', KEYS[1], window)
  return 0
`;

/** Returns 0 if the name may go on, or how many milliseconds until the oldest name leaves. */
export async function takePlace(redis: Redis, address: string, name: string, limit: number, windowMs: number): Promise<number> {
  return Number(await redis.eval(TAKE_PLACE, 1, `address-names:${address}`, limit, windowMs, name));
}
