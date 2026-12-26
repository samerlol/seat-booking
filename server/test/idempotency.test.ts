import { setTimeout as pause } from 'node:timers/promises';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import type { Pool } from 'pg';
import { QUEUE } from '../src/infrastructure/queue/job-names';
import { API_1, API_2, PROXY, type Reply } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { cancel, confirm, hold, seatStatus } from './support/holds';

let db: Pool;
let eventId: string;
let sara: string;
let key: string;

beforeAll(() => {
  db = connect();
});
afterAll(() => db.end());
beforeEach(async () => {
  eventId = await newEvent(db);
  [sara, key] = [uniqueId('sara'), uniqueId('key')];
});
afterEach(async () => {
  expect(await findProblems(db, eventId)).toEqual([]);
});

const holdWithKey = (seatIds: string[], api = PROXY) => hold(eventId, sara, seatIds, api, key);
const lockSeat = (seatId: string) =>
  closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = $2 FOR UPDATE`, [eventId, seatId]);
const countHolds = async () =>
  (await db.query(`SELECT count(*)::int AS holds FROM holds WHERE event_id = $1`, [eventId])).rows[0].holds;
const makeKeyOlder = (time: string) =>
  db.query(`UPDATE idempotency_keys SET created_at = created_at - $2::interval WHERE user_id = $1`, [sara, time]);

async function forgetRequests() {
  const redis = new Redis(process.env.REDIS_URL!);
  try {
    await redis.del(await redis.keys(`*${sara}*`));
  } finally {
    await redis.quit();
  }
}

function expectSame(again: Reply, first: Reply) {
  expect({ status: again.status, text: again.text }).toEqual({ status: first.status, text: first.text });
}
function expectKeyReused(reply: Reply) {
  expect({ status: reply.status, body: reply.body }).toEqual({
    status: 422,
    body: { error: { code: 'IDEMPOTENCY_KEY_REUSED', message: expect.any(String) } },
  });
}

describe('a hold with an Idempotency-Key, sent again later', () => {
  test('gives the first 201 again and changes nothing, even after the hold was cancelled', async () => {
    const first = await holdWithKey(['B-4-7']);
    expect(first.status).toBe(201);
    await cancel(first.body.holdId, sara);
    expectSame(await holdWithKey(['B-4-7']), first);
    expect(await countHolds()).toBe(1);
    expect(await seatStatus(eventId, 'B-4-7')).toBe('free');

    const queue = new Queue(QUEUE, { connection: { url: process.env.REDIS_URL } });
    try {
      const jobs = (await queue.getDelayed()).filter((job) => job.data.holdId === first.body.holdId);
      expect(jobs).toHaveLength(1);
    } finally {
      await queue.close();
    }
  });

  test('gives the first 409 again, even after the seat became free (decision 7)', async () => {
    const omar = uniqueId('omar');
    const taken = await hold(eventId, omar, ['B-4-7']);
    const first = await holdWithKey(['B-4-7']);
    expect(first.body.error.code).toBe('SEAT_UNAVAILABLE');
    await cancel(taken.body.holdId, omar);
    expectSame(await holdWithKey(['B-4-7']), first);
    expect((await hold(eventId, sara, ['B-4-7'], PROXY, uniqueId('new'))).status).toBe(201);
  });

  test('gives the first 400 again', async () => {
    const first = await holdWithKey([]);
    expect(first.status).toBe(400);
    expectSame(await holdWithKey([]), first);
  });

  test('works even when the user has no requests left, and does not use one', async () => {
    const first = await holdWithKey(['B-4-7']);
    for (let i = 0; i < 5; i++) expectSame(await holdWithKey(['B-4-7']), first);
    for (let i = 0; i < 9; i++) expect((await hold(eventId, sara, ['B-4-8'])).status).toBe(409);
    expect((await hold(eventId, sara, ['B-4-8'])).status).toBe(429);
    expectSame(await holdWithKey(['B-4-7']), first);
  });

  test('also when its own request is no longer one of the last 10', async () => {
    const first = await holdWithKey(['B-4-7']);
    await forgetRequests(); // as if a minute had passed
    for (let i = 0; i < 10; i++) await hold(eventId, sara, []);
    expect((await hold(eventId, sara, ['B-4-8'], PROXY, uniqueId('new'))).status).toBe(429);
    expectSame(await holdWithKey(['B-4-7']), first);
  });

  test("another user's key with the same text has nothing to do with it", async () => {
    await holdWithKey(['B-4-7']);
    const omar = await hold(eventId, uniqueId('omar'), ['B-4-8'], PROXY, key);
    expect(omar.status).toBe(201);
    expect(omar.body.seatIds).toEqual(['B-4-8']);
  });
});

describe('a user over the limit', () => {
  test('gets the 429 without waiting for the key, even when nobody can write one', async () => {
    for (let i = 0; i < 10; i++) await hold(eventId, sara, []);
    const gate = await closeGate(db, `LOCK TABLE idempotency_keys IN SHARE MODE`, []); // reading still works
    try {
      const reply = await Promise.race([holdWithKey(['B-4-7']), pause(1_000, 'no answer within a second')]);
      expect(reply).toMatchObject({ status: 429 });
    } finally {
      await gate.open();
    }
  });

  test('still gets the 201 for a repeat of the 10th request, while that one is waiting for its seat', async () => {
    for (let i = 0; i < 9; i++) await hold(eventId, sara, []);
    const gate = await lockSeat('B-4-7');
    try {
      const tenth = holdWithKey(['B-4-7'], API_1);
      await waitUntilBlocked(db, { 'api-1': 1 });
      expect((await hold(eventId, sara, ['B-4-7'], API_2)).status).toBe(429); // no requests left
      const repeat = holdWithKey(['B-4-7'], API_2);
      await waitUntilBlocked(db, { 'api-1': 1, 'api-2': 1 });
      await gate.open();
      expect((await tenth).status).toBe(201);
      expectSame(await repeat, await tenth);
    } finally {
      await gate.open();
    }
  });
});

describe('422 IDEMPOTENCY_KEY_REUSED', () => {
  test('for different seats. Nothing is held, it counts as a request, and the first response is still there', async () => {
    const first = await holdWithKey(['B-4-7']);
    await cancel(first.body.holdId, sara);
    for (let i = 0; i < 9; i++) expectKeyReused(await holdWithKey(['B-4-8']));
    expect((await holdWithKey(['B-4-8'])).status).toBe(429);
    expect(await countHolds()).toBe(1);
    expectSame(await holdWithKey(['B-4-7']), first);
  });

  test('for the same seats in another event', async () => {
    await holdWithKey(['B-4-7']);
    expectKeyReused(await hold(await newEvent(db), sara, ['B-4-7'], PROXY, key));
  });

  test('also when both arrive at the same moment', async () => {
    const gate = await lockSeat('B-4-7');
    try {
      const first = holdWithKey(['B-4-7'], API_1);
      await waitUntilBlocked(db, { 'api-1': 1 });
      const second = holdWithKey(['C-1-1'], API_2); // C-1-1 is free, so this one can only wait for the key
      await waitUntilBlocked(db, { 'api-1': 1, 'api-2': 1 });
      await gate.open();
      expect((await first).status).toBe(201);
      expectKeyReused(await second);
    } finally {
      await gate.open();
    }
  });
});

describe('a key lives for 24 hours', () => {
  test('just before that it still gives the first response, and after that it starts again', async () => {
    const first = await holdWithKey(['B-4-7']);
    await cancel(first.body.holdId, sara);
    await makeKeyOlder('23 hours 59 minutes');
    expectSame(await holdWithKey(['B-4-7']), first);
    await makeKeyOlder('1 minute');
    const next = await holdWithKey(['B-4-8']); // may now be another request
    expect(next.status).toBe(201);
    expect(next.body.holdId).not.toBe(first.body.holdId);
    expectSame(await holdWithKey(['B-4-8']), next);
  });

  test('two requests that reuse an old key at the same moment still make one hold', async () => {
    await cancel((await holdWithKey(['B-4-7'])).body.holdId, sara);
    await makeKeyOlder('25 hours');
    const gate = await lockSeat('B-4-7');
    try {
      const requests = [API_1, API_2].map((api) => holdWithKey(['B-4-7'], api));
      await waitUntilBlocked(db, { 'api-1': 1, 'api-2': 1 });
      await gate.open();
      const [first, second] = await Promise.all(requests);
      expect(first!.status).toBe(201);
      expectSame(second!, first!);
    } finally {
      await gate.open();
    }
    expect(await countHolds()).toBe(2); // the one from yesterday and one new one
  });
});

describe('answers that are never saved', () => {
  test('429: the same key works as soon as the user may send requests again', async () => {
    for (let i = 0; i < 10; i++) await hold(eventId, sara, []);
    expect((await holdWithKey(['B-4-7'])).status).toBe(429);
    await forgetRequests(); // as if a minute had passed
    expect((await holdWithKey(['B-4-7'])).status).toBe(201);
  });

  test('500: after a crash in the middle, the same key starts again', async () => {
    const gate = await lockSeat('B-4-7');
    try {
      const crashing = holdWithKey(['B-4-7'], API_1);
      await waitUntilBlocked(db, { 'api-1': 1 });
      await db.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity
         WHERE application_name = 'api-1' AND wait_event_type = 'Lock'`,
      );
      expect((await crashing).status).toBe(500);
    } finally {
      await gate.open();
    }
    expect((await holdWithKey(['B-4-7'])).status).toBe(201);
    expect(await countHolds()).toBe(1);
  });
});

describe('a confirm with an Idempotency-Key', () => {
  test('sent twice at the same moment, and once more later: one booking and identical responses', async () => {
    const { holdId } = (await hold(eventId, sara, ['B-4-7'])).body;
    const gate = await closeGate(db, `SELECT 1 FROM holds WHERE id = $1 FOR UPDATE`, [holdId]);
    let replies: Reply[];
    try {
      const requests = [API_1, API_2].map((api) => confirm(holdId, sara, api, key));
      await waitUntilBlocked(db, { 'api-1': 1, 'api-2': 1 });
      await gate.open();
      replies = await Promise.all(requests);
    } finally {
      await gate.open();
    }
    replies.push(await confirm(holdId, sara, PROXY, key));
    expect(replies[0]!.status).toBe(200);
    for (const reply of replies) expectSame(reply, replies[0]!);
  });

  test('gives the first 409 again', async () => {
    const { holdId } = (await hold(eventId, sara, ['B-4-7'])).body;
    await cancel(holdId, sara);
    const first = await confirm(holdId, sara, PROXY, key);
    expect(first.body.error.code).toBe('HOLD_NOT_ACTIVE');
    expectSame(await confirm(holdId, sara, PROXY, key), first);
  });

  test('422 for another hold, or when the key was already used to make the hold', async () => {
    const first = (await holdWithKey(['B-4-7'])).body.holdId;
    expectKeyReused(await confirm(first, sara, PROXY, key));
    const other = uniqueId('key');
    expect((await confirm(first, sara, PROXY, other)).status).toBe(200);
    const second = (await hold(eventId, sara, ['B-4-8'])).body.holdId;
    expectKeyReused(await confirm(second, sara, PROXY, other));
  });
});

test.each([
  ['empty', ''],
  ['longer than 255 characters', 'k'.repeat(256)],
  // 5.5 KB: too long for a Postgres index, but short enough to get through nginx.
  ['too long for Postgres to index', Array.from({ length: 150 }, () => uniqueId('')).join('')],
])('400 INVALID_REQUEST for a key that is %s', async (_, badKey) => {
  const reply = await hold(eventId, sara, ['B-4-7'], PROXY, badKey);
  expect(reply.status).toBe(400);
  expect(reply.body.error.code).toBe('INVALID_REQUEST');
  expect(await countHolds()).toBe(0);
});
