import { setTimeout as pause } from 'node:timers/promises';
import Redis from 'ioredis';
import type { Pool } from 'pg';
import { takeTurn } from '../src/modules/rate-limiting/infrastructure/sliding-window';
import { API_1, API_2, PROXY, type Reply } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { cancel, confirm, hold } from './support/holds';
import { openOwnApi } from './support/own-api';
import { join } from './support/waitlist';

describe('the limit itself, with a short window and the real Redis', () => {
  let redis: Redis;
  let user: string;
  beforeAll(() => {
    redis = new Redis(process.env.REDIS_URL!);
  });
  afterAll(() => redis.quit());
  beforeEach(() => {
    user = uniqueId('sara');
  });

  test('allows 3 in any 400 ms, wherever the 400 ms start, and says exactly how long to wait', async () => {
    const turn = async () => {
      const start = performance.now();
      const wait = await takeTurn(redis, user, 3, 400);
      return { start, wait, end: performance.now() };
    };
    const accepted = [await turn()];
    await pause(250); // A counter that resets every 400 ms would now allow 2 more, and 3 again right after its reset.
    while (accepted.length < 10) {
      let next = await turn();
      if (next.wait > 0) {
        expect(next.wait).toBeLessThanOrEqual(400);
        await pause(next.wait + 2); // timers and Redis both round to whole milliseconds
        next = await turn();
      }
      expect(next.wait).toBe(0);
      accepted.push(next);
    }
    for (let i = 3; i < accepted.length; i++) {
      expect(accepted[i]!.end - accepted[i - 3]!.start).toBeGreaterThan(398); // 4 in a row never fit in 400 ms
    }
  });

  test('allows exactly 10 of 50 at the same moment', async () => {
    // All 50 are sent before the first answer comes back. If the limit read the count in one step and
    // added to it in another, all 50 would read "0 so far".
    const waits = await Promise.all(Array.from({ length: 50 }, () => takeTurn(redis, user, 10, 60_000)));
    expect(waits.filter((wait) => wait === 0)).toHaveLength(10);
  });

  test('a refused request does not count, so trying again does not make the wait longer', async () => {
    expect(await takeTurn(redis, user, 1, 60_000)).toBe(0);
    await pause(50);
    const first = await takeTurn(redis, user, 1, 60_000);
    const second = await takeTurn(redis, user, 1, 60_000);
    expect(first).toBeGreaterThan(0);
    expect(second).toBeGreaterThan(0);
    expect(second).toBeLessThanOrEqual(first);
  });

  test('leaves nothing behind in Redis for users who stopped', async () => {
    await takeTurn(redis, user, 3, 200);
    await pause(250);
    expect(await redis.keys(`*${user}*`)).toEqual([]);
  });
});

describe('POST /events/:eventId/holds, more than 10 times a minute', () => {
  let db: Pool;
  let eventId: string;
  let sara: string;
  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
  beforeEach(async () => {
    eventId = await newEvent(db);
    sara = uniqueId('sara');
  });
  afterEach(async () => {
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  test('429 RATE_LIMITED: counts only hold requests, for each user, over all events', async () => {
    const start = Date.now();
    for (let i = 0; i < 10; i++) {
      const reply = await hold(eventId, sara, ['B-4-7']);
      expect(reply.status).toBe(201);
      await cancel(reply.body.holdId, sara); // does not count
    }
    for (const event of [eventId, await newEvent(db)]) {
      const reply = await hold(event, sara, ['B-4-7']);
      const seconds = Number(reply.headers.get('Retry-After'));
      expect(reply.status).toBe(429);
      expect(reply.body).toEqual({ error: { code: 'RATE_LIMITED', message: expect.stringContaining(`${seconds} second`) } });
      // The first request is at most as old as this test, so the rest of its minute is still to come.
      const testSeconds = (Date.now() - start) / 1000;
      expect(seconds).toBeGreaterThanOrEqual(Math.floor(60 - testSeconds));
      expect(seconds).toBeLessThanOrEqual(60);
    }
    expect((await hold(eventId, uniqueId('omar'), ['B-4-7'])).status).toBe(201);
  });

  test('requests that fail count too (decision 6)', async () => {
    for (let i = 0; i < 10; i++) expect((await hold(eventId, sara, [])).status).toBe(400);
    expect((await hold(eventId, sara, ['B-4-7'])).status).toBe(429);
  });

  test('the 429 comes at once, even when other requests use every database connection', async () => {
    for (let i = 0; i < 10; i++) await hold(eventId, sara, [], API_2);
    const gate = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = 'B-4-7' FOR UPDATE`, [eventId]);
    try {
      const waiting = Array.from({ length: 10 }, () => hold(eventId, uniqueId('user'), ['B-4-7'], API_1));
      await waitUntilBlocked(db, { 'api-1': 10 });
      const reply = await Promise.race([hold(eventId, sara, ['C-1-1'], API_1), pause(1_000, 'no answer within a second')]);
      expect(reply).toMatchObject({ status: 429 });
      await gate.open();
      await Promise.all(waiting);
    } finally {
      await gate.open();
    }
  });

  test('without Redis, one API still allows only 20 a minute', async () => {
    const own = await openOwnApi();
    try {
      await own.start();
      await own.redis.cut();
      const replies = await Promise.all(Array.from({ length: 30 }, () => hold(eventId, sara, ['A-1-1'], own.url)));
      const refused = replies.filter((reply) => reply.status === 429);
      expect(refused).toHaveLength(10);
      for (const { headers } of refused) {
        expect(Number(headers.get('Retry-After'))).toBeGreaterThan(50);
        expect(Number(headers.get('Retry-After'))).toBeLessThanOrEqual(60);
      }
    } finally {
      await own.close();
    }
  });

  test.each(['cut', 'freeze'] as const)('holds still work without Redis, but without a limit (%s, decision 9)', async (failure) => {
    const own = await openOwnApi();
    try {
      await own.start();
      await own.redis[failure]();
      const replies = await Promise.all(
        Array.from({ length: 12 }, (_, i) => hold(eventId, sara, [`A-1-${(i % 10) + 1}`], own.url)),
      );
      expect(replies.map((reply) => reply.status).sort()).toEqual([201, ...Array(11).fill(409)]);
    } finally {
      await own.close();
    }
  });
});

describe('joining and confirming have limits of their own', () => {
  const UNKNOWN_HOLD = '00000000-0000-4000-8000-000000000000';
  let db: Pool;
  let eventId: string;
  let sara: string;
  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
  beforeEach(async () => {
    eventId = await newEvent(db);
    sara = uniqueId('sara');
  });

  function expectRefused(reply: Reply, what: string) {
    expect(reply.status).toBe(429);
    const seconds = Number(reply.headers.get('Retry-After'));
    expect(seconds).toBeGreaterThan(30);
    expect(seconds).toBeLessThanOrEqual(60);
    expect(reply.body).toEqual({
      error: { code: 'RATE_LIMITED', message: `Too many ${what}. Try again in ${seconds} seconds` },
    });
  }

  test('429 for the 21st request to join a waitlist in a minute', async () => {
    expect((await join(eventId, sara, 'B', 2)).status).toBe(201);
    for (let i = 0; i < 19; i++) expect((await join(eventId, sara, 'B', 2)).status).toBe(409); // these count too
    expectRefused(await join(eventId, sara, 'C', 2), 'waitlist requests');
    expect((await join(eventId, uniqueId('omar'), 'C', 2)).status).toBe(201);
    expect((await hold(eventId, sara, ['B-4-7'])).status).toBe(201);
  });

  test('429 for the 31st request to confirm in a minute. A repeated answer does not count', async () => {
    const [{ body }, key] = [await hold(eventId, sara, ['B-4-7']), uniqueId('key')];
    const first = await confirm(body.holdId, sara, PROXY, key);
    expect(first.status).toBe(200);
    for (let i = 0; i < 5; i++) expect((await confirm(body.holdId, sara, PROXY, key)).text).toBe(first.text);
    for (let i = 0; i < 29; i++) expect((await confirm(UNKNOWN_HOLD, sara)).status).toBe(404);
    expectRefused(await confirm(UNKNOWN_HOLD, sara), 'confirm requests');
    expectRefused(await confirm(UNKNOWN_HOLD, sara, PROXY, uniqueId('new')), 'confirm requests');
    expect((await confirm(body.holdId, sara, PROXY, key)).text).toBe(first.text);
  });

  test('a user without any hold requests left can still confirm', async () => {
    const { body } = await hold(eventId, sara, ['B-4-7']);
    for (let i = 0; i < 9; i++) await hold(eventId, sara, ['B-4-8']);
    expect((await hold(eventId, sara, ['B-4-8'])).status).toBe(429);
    expect((await confirm(body.holdId, sara)).status).toBe(200);
  });
});
