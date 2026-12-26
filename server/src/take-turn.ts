import type Redis from 'ioredis';

export async function takeTurn(_redis: Redis, _userId: string, _limit: number, _windowMs: number): Promise<number> {
  throw new Error('Not written yet');
}
