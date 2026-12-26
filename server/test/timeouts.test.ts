import { setTimeout as pause } from 'node:timers/promises';
import { Pool } from 'pg';
import { databaseOptions } from '../src/infrastructure/database/database-options';
import { isDatabaseBusy } from '../src/infrastructure/database/is-database-busy';
import { API_1 } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { hold, holdStatus, MOVE_EXPIRY, waitUntilEnded } from './support/holds';

const NO_ANSWER = 'no answer within 5 seconds';
const within5Seconds = <T>(answer: Promise<T>) => Promise.race([answer, pause(5_000, NO_ANSWER, { ref: false })]);

let db: Pool;
let eventId: string;
beforeAll(() => {
  db = connect();
});
afterAll(() => db.end());
beforeEach(async () => {
  eventId = await newEvent(db);
});
afterEach(async () => {
  expect(await findProblems(db, eventId)).toEqual([]);
});

const lockSeat = (seatId: string) =>
  closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = $2 FOR UPDATE`, [eventId, seatId]);

test('503 SERVER_BUSY: ten requests wait for a stuck seat and use every connection, but nobody waits for ever', async () => {
  const [sara, key] = [uniqueId('sara'), uniqueId('key')];
  const gate = await lockSeat('B-4-7');
  try {
    const waiting = [
      hold(eventId, sara, ['B-4-7'], API_1, key),
      ...Array.from({ length: 9 }, () => hold(eventId, uniqueId('user'), ['B-4-7'], API_1)),
    ];
    await waitUntilBlocked(db, { 'api-1': 10 });
    const other = await within5Seconds(hold(eventId, uniqueId('omar'), ['C-1-1'], API_1));
    expect(other).toMatchObject({ status: 201 });
    for (const reply of await within5Seconds(Promise.all(waiting))) {
      expect(reply).toMatchObject({
        status: 503,
        text: '{"error":{"code":"SERVER_BUSY","message":"The server is busy. Please try again"}}',
      });
      expect((reply as Exclude<typeof reply, string>).headers.get('Retry-After')).toBe('2');
    }
  } finally {
    await gate.open();
  }
  expect((await hold(eventId, sara, ['B-4-7'], API_1, key)).status).toBe(201); // the 503 was not saved
});

test('a worker gives up on a stuck hold too, goes on with other work, and ends the hold later', async () => {
  const [stuck, other] = await Promise.all(
    ['A-1-1', 'B-1-1'].map(async (seat) => (await hold(eventId, uniqueId('user'), [seat])).body.holdId as string),
  );
  // The lock that a worker needs first when it ends the hold on A-1-1.
  const gate = await closeGate(db, `SELECT 1 FROM sections WHERE event_id = $1 AND section = 'A' FOR UPDATE`, [eventId]);
  try {
    await db.query(MOVE_EXPIRY, [stuck, -1_000]);
    await waitUntilBlocked(db, { worker: 2 }); // both sweeps are stuck
    await db.query(MOVE_EXPIRY, [other, -5_000]); // a sweep starts with the oldest hold
    await waitUntilEnded(db, other!);
    expect(await holdStatus(db, stuck!)).toBe('active');
  } finally {
    await gate.open();
  }
  await waitUntilEnded(db, stuck!);
});

describe('what counts as busy', () => {
  test('no free connection, no lock or no result in time', async () => {
    const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1, connectionTimeoutMillis: 50 });
    const client = await pool.connect();
    try {
      const noConnection = await pool.connect().catch((error: unknown) => error);
      expect(noConnection).toBeInstanceOf(Error);
      expect(isDatabaseBusy(noConnection)).toBe(true);
      await client.query(`SET statement_timeout = 50`);
      expect(isDatabaseBusy(await client.query(`SELECT pg_sleep(5)`).catch((error: unknown) => error))).toBe(true);
      expect(isDatabaseBusy(await client.query(`SELECT 1 / 0`).catch((error: unknown) => error))).toBe(false);
    } finally {
      client.release();
      await pool.end();
    }
  });

  test('migrations may take as long as they need', () => {
    expect(databaseOptions('migrate', 'postgres://x').extra).not.toHaveProperty('statement_timeout');
  });
});
