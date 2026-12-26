import { randomInt } from 'node:crypto';
import { hostname } from 'node:os';
import { setTimeout as pause } from 'node:timers/promises';
import Redis from 'ioredis';
import type { Pool } from 'pg';
import { USERS_PER_ADDRESS_MINUTES } from '../src/config/rules';
import { takePlace } from '../src/modules/rate-limiting/infrastructure/address-names';
import { MemoryAddressNames } from '../src/modules/rate-limiting/infrastructure/memory-address-names';
import { API_1, send, type Reply } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { openOwnApi, type OwnApi } from './support/own-api';
import { waitUntil } from './support/wait';

/** An address that no other test uses. */
const newAddress = () => `10.${randomInt(256)}.${randomInt(256)}.${randomInt(256)}`;

describe('the list of names, with the real Redis', () => {
  let redis: Redis;
  let home: string;
  beforeAll(() => {
    redis = new Redis(process.env.REDIS_URL!);
  });
  afterAll(() => redis.quit());
  beforeEach(() => {
    home = newAddress();
  });

  test('allows exactly 10 of 50 new names at the same moment', async () => {
    const waits = await Promise.all(Array.from({ length: 50 }, (_, i) => takePlace(redis, home, `user-${i}`, 10, 60_000)));
    expect(waits.filter((wait) => wait === 0)).toHaveLength(10);
  });

  test('a name that comes back gets a new time, so the one that was quiet the longest leaves first', async () => {
    for (const name of ['sara', 'omar', 'sara']) {
      expect(await takePlace(redis, home, name, 2, 60_000)).toBe(0);
      await pause(5); // names with the same millisecond would be sorted by the alphabet
    }
    expect(await redis.zrange(`address-names:${home}`, 0, -1)).toEqual(['omar', 'sara']);
  });

  test('a new name can come once the old ones are gone, and nothing stays behind in Redis', async () => {
    await takePlace(redis, home, 'sara', 1, 200);
    await pause(250);
    expect(await redis.exists(`address-names:${home}`)).toBe(0);
    expect(await takePlace(redis, home, 'omar', 1, 200)).toBe(0);
  });
});

test('the list of names in memory follows the same rules', () => {
  const memory = new MemoryAddressNames(600);
  expect(memory.takePlace('home', 'sara', 2, 0)).toBe(0);
  expect(memory.takePlace('home', 'omar', 2, 100)).toBe(0);
  expect(memory.takePlace('home', 'sara', 2, 200)).toBe(0); // a new time for sara, so omar is the oldest now
  expect(memory.takePlace('home', 'lina', 2, 300)).toBe(400);
  expect(memory.takePlace('office', 'lina', 2, 300)).toBe(0);
  expect(memory.takePlace('home', 'lina', 2, 699)).toBe(1);
  expect(memory.takePlace('home', 'lina', 2, 700)).toBe(0); // omar has left
  expect(memory.takePlace('home', 'omar', 2, 701)).toBe(99); // until sara leaves at 800
  expect(memory.size).toBe(2);
  memory.forgetOldAddresses(900);
  expect(memory.size).toBe(1);
});

describe('MAX_USERS_PER_ADDRESS=3', () => {
  let db: Pool;
  let eventId: string;
  let home: string;
  let own: OwnApi;
  let api: string;
  let names: string[];
  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
  beforeEach(async () => {
    eventId = await newEvent(db);
    home = newAddress();
    names = ['sara', 'omar', 'lina', 'adam'].map(uniqueId);
    own = await openOwnApi(0, { MAX_USERS_PER_ADDRESS: '3' });
    await own.start();
    api = inPrivateNetwork(own);
  });
  afterEach(async () => {
    await own.close();
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  /** Through this container's own address in Docker's network, like nginx. There the API believes X-Forwarded-For. */
  const inPrivateNetwork = ({ url }: OwnApi) => url.replace('127.0.0.1', hostname());

  function hold(address: string, user: string, seat: string, to = api, key?: string): Promise<Reply> {
    const headers = { 'X-Forwarded-For': address, ...(key && { 'Idempotency-Key': key }) };
    return send('POST', `${to}/events/${eventId}/holds`, { user, headers, body: { seatIds: [seat] } });
  }
  const join = (address: string, user: string) =>
    send('POST', `${api}/events/${eventId}/waitlist`, {
      user,
      headers: { 'X-Forwarded-For': address },
      body: { section: 'B', count: 1 },
    });

  async function useAllNames(to = api): Promise<void> {
    for (const [i, name] of names.slice(0, 3).entries()) {
      expect((await hold(home, name, `A-1-${i + 1}`, to)).status).toBe(201);
    }
  }

  function expectRefused(reply: Reply): void {
    expect(reply.status).toBe(429);
    const seconds = Number(reply.headers.get('Retry-After'));
    expect(seconds).toBeGreaterThan(USERS_PER_ADDRESS_MINUTES * 60 - 30);
    expect(seconds).toBeLessThanOrEqual(USERS_PER_ADDRESS_MINUTES * 60);
    expect(reply.body).toEqual({
      error: {
        code: 'RATE_LIMITED',
        message: `Too many different names from this network address. Try again in ${seconds} seconds`,
      },
    });
  }

  test('the 4th name from one address gets a 429, and the first 3 can go on', async () => {
    await useAllNames();
    expectRefused(await hold(home, names[3]!, 'A-2-1'));
    expectRefused(await join(home, names[3]!));
    for (const name of names.slice(0, 3)) expect((await join(home, name)).status).toBe(201);
    expect((await hold(newAddress(), names[3]!, 'A-2-1')).status).toBe(201);
  });

  test('a name that comes back is not counted twice', async () => {
    for (let i = 0; i < 5; i++) await hold(home, names[0]!, 'A-1-1');
    expect((await hold(home, names[1]!, 'A-1-2')).status).toBe(201);
    expect((await join(home, names[2]!)).status).toBe(201);
    expectRefused(await hold(home, names[3]!, 'A-2-1'));
  });

  test('two APIs share the count', async () => {
    const other = await openOwnApi(0, { MAX_USERS_PER_ADDRESS: '3', PORT: '4101' });
    try {
      await other.start();
      expect((await hold(home, names[0]!, 'A-1-1', api)).status).toBe(201);
      expect((await hold(home, names[1]!, 'A-1-2', inPrivateNetwork(other))).status).toBe(201);
      expect((await hold(home, names[2]!, 'A-1-3', api)).status).toBe(201);
      expectRefused(await hold(home, names[3]!, 'A-2-1', inPrivateNetwork(other)));
      expectRefused(await hold(home, names[3]!, 'A-2-1', api));
    } finally {
      await other.close();
    }
  });

  test('a saved answer is still repeated, but the same name can do nothing new', async () => {
    const key = uniqueId('key');
    const first = await hold(newAddress(), names[3]!, 'A-2-1', api, key);
    expect(first.status).toBe(201);
    await useAllNames();
    expect((await hold(home, names[3]!, 'A-2-1', api, key)).text).toBe(first.text);
    expectRefused(await hold(home, names[3]!, 'A-2-1', api, uniqueId('new')));
  });

  test('a refused request never needs the database', async () => {
    await useAllNames();
    await own.postgres.cut();
    expectRefused(await hold(home, names[3]!, 'A-2-1'));
  });

  test('without Redis, the API counts alone', async () => {
    await own.redis.cut();
    await useAllNames();
    expectRefused(await hold(home, names[3]!, 'A-2-1'));
    expect((await join(home, names[0]!)).status).toBe(201);
  });

  test('a made-up address is ignored if the request does not come from a private network', async () => {
    // Over 127.0.0.1 every request has the same real address. The names of an earlier run may still count.
    const replies: Reply[] = [];
    for (const [i, name] of names.entries()) replies.push(await hold(newAddress(), name, `A-1-${i + 1}`, own.url));
    expectRefused(replies.at(-1)!);
  });
});

test('switched off, as in docker-compose.yml, it never asks Redis', async () => {
  const db = connect();
  const redis = new Redis(process.env.REDIS_URL!);
  const monitor = await redis.monitor();
  try {
    const sara = uniqueId('sara');
    const scripts: string[][] = [];
    monitor.on('monitor', (_time: string, command: string[]) => {
      if (command[0]?.toLowerCase() === 'eval' && command.some((part) => part.includes(sara))) scripts.push(command);
    });
    const body = { seatIds: ['A-1-1'] };
    expect((await send('POST', `${API_1}/events/${await newEvent(db)}/holds`, { user: sara, body })).status).toBe(201);
    // The address comes before the user's own limit. So once that one is here, nothing else can follow.
    await waitUntil('the limit of the user', () => Promise.resolve({ done: scripts.length > 0, saw: scripts }));
    expect(scripts.map((command) => command[3])).toEqual([`hold-requests:${sara}`]);
  } finally {
    monitor.disconnect();
    await redis.quit();
    await db.end();
  }
});
