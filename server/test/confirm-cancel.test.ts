import type { Pool } from 'pg';
import { API_1, API_2, type Reply } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { cancel, confirm, hold, holdStatus, me, MOVE_EXPIRY, seatStatus, waitUntilEnded } from './support/holds';

let db: Pool;
let eventId: string;
let sara: string;
let omar: string;

beforeAll(() => {
  db = connect();
});
afterAll(() => db.end());
beforeEach(async () => {
  eventId = await newEvent(db);
  [sara, omar] = [uniqueId('sara'), uniqueId('omar')];
});
afterEach(async () => {
  expect(await findProblems(db, eventId)).toEqual([]);
});

const holdSeats = async (user: string, seatIds: string[]): Promise<string> =>
  (await hold(eventId, user, seatIds)).body.holdId;

function expectError(reply: Reply, status: number, code: string) {
  expect({ status: reply.status, body: reply.body }).toEqual({
    status,
    body: { error: { code, message: expect.any(String) } },
  });
}

describe('POST /holds/:holdId/confirm', () => {
  test('200: turns the hold into a booking', async () => {
    const holdId = await holdSeats(sara, ['B-4-10', 'B-4-9']);
    const reply = await confirm(holdId, sara);
    expect(reply.status).toBe(200);
    expect(reply.body).toEqual({ bookingId: expect.any(String), seatIds: ['B-4-9', 'B-4-10'] });
    expect(await seatStatus(eventId, 'B-4-9', sara)).toBe('booked');
    expect(await me(sara)).toMatchObject({
      activeHold: null,
      bookings: [{ bookingId: reply.body.bookingId, seatIds: ['B-4-9', 'B-4-10'] }],
    });
  });

  test('the user can hold other seats after confirming', async () => {
    await confirm(await holdSeats(sara, ['B-4-7']), sara);
    expect((await hold(eventId, sara, ['B-4-8'])).status).toBe(201);
  });

  test('409 HOLD_NOT_ACTIVE when it is already confirmed', async () => {
    const holdId = await holdSeats(sara, ['B-4-7']);
    await confirm(holdId, sara);
    expectError(await confirm(holdId, sara), 409, 'HOLD_NOT_ACTIVE');
  });

  test('409 HOLD_NOT_ACTIVE when it was cancelled', async () => {
    const holdId = await holdSeats(sara, ['B-4-7']);
    await cancel(holdId, sara);
    expectError(await confirm(holdId, sara), 409, 'HOLD_NOT_ACTIVE');
  });

  test('409 HOLD_EXPIRED after a worker expired it', async () => {
    const holdId = await holdSeats(sara, ['B-4-7']);
    await db.query(MOVE_EXPIRY, [holdId, 0]);
    await waitUntilEnded(db, holdId);
    expectError(await confirm(holdId, sara), 409, 'HOLD_EXPIRED');
  });
});

describe('DELETE /holds/:holdId', () => {
  test('204: the seats are free at once, for anyone', async () => {
    const holdId = await holdSeats(sara, ['B-4-7', 'B-4-8']);
    const reply = await cancel(holdId, sara);
    expect(reply.status).toBe(204);
    expect(reply.body).toBeUndefined();
    expect((await hold(eventId, omar, ['B-4-7'])).status).toBe(201);
    expect((await hold(eventId, sara, ['B-4-8'])).status).toBe(201);
  });

  test('409 HOLD_NOT_ACTIVE when it is already confirmed', async () => {
    const holdId = await holdSeats(sara, ['B-4-7']);
    await confirm(holdId, sara);
    expectError(await cancel(holdId, sara), 409, 'HOLD_NOT_ACTIVE');
    expect(await seatStatus(eventId, 'B-4-7')).toBe('booked');
  });

  test('409 HOLD_NOT_ACTIVE when its time is over', async () => {
    const holdId = await holdSeats(sara, ['B-4-7']);
    await db.query(MOVE_EXPIRY, [holdId, 0]);
    expectError(await cancel(holdId, sara), 409, 'HOLD_NOT_ACTIVE');
    await waitUntilEnded(db, holdId);
    expect(await holdStatus(db, holdId)).toBe('expired');
  });
});

describe.each([
  ['confirm', confirm],
  ['cancel', cancel],
])('%s: 404 HOLD_NOT_FOUND', (_, action) => {
  test('for a hold that belongs to someone else, which stays active', async () => {
    const holdId = await holdSeats(sara, ['B-4-7']);
    expectError(await action(holdId, omar), 404, 'HOLD_NOT_FOUND');
    expect(await holdStatus(db, holdId)).toBe('active');
  });

  test.each(['00000000-0000-4000-8000-000000000000', 'not-an-id'])('for the unknown id %s', async (holdId) => {
    expectError(await action(holdId, sara), 404, 'HOLD_NOT_FOUND');
  });
});

test('confirm and cancel at the same moment: exactly one of them wins', async () => {
  for (let run = 0; run < 10; run++) {
    const user = uniqueId('user');
    const holdId = await holdSeats(user, [`C-1-${run + 1}`]);
    const gate = await closeGate(db, `SELECT 1 FROM holds WHERE id = $1 FOR UPDATE`, [holdId]);
    try {
      const actions = [() => confirm(holdId, user, API_1), () => cancel(holdId, user, API_2)];
      if (run % 2 === 1) actions.reverse();
      const replies = actions.map((action) => action());
      await waitUntilBlocked(db, { 'api-1': 1, 'api-2': 1 });
      await gate.open();
      const winners = (await Promise.all(replies)).filter((reply) => {
        if (reply.status >= 300) expectError(reply, 409, 'HOLD_NOT_ACTIVE');
        return reply.status < 300;
      });
      expect(winners).toHaveLength(1);
      expect(await holdStatus(db, holdId)).toBe(winners[0]!.status === 200 ? 'confirmed' : 'cancelled');
    } finally {
      await gate.open();
    }
  }
});
