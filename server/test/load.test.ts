import type { Pool } from 'pg';
import { countSeats, percentile95 } from '../tools/load/load-report';
import { simulateUsers } from '../tools/load/simulate-users';
import { PROXY } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { hold } from './support/holds';

// The load script says "0 double bookings". These tests check that it would also say 1.
describe('the load script', () => {
  let db: Pool;
  let eventId: string;
  const seats = () => countSeats({ query: async (sql, values) => (await db.query(sql, values)).rows }, eventId);

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
  beforeEach(async () => {
    eventId = await newEvent(db);
  });

  /** Writes a booking straight into the database, past every check of the API. */
  async function forceBooking(seatIds: string[], live: boolean) {
    const { rows } = await db.query(
      `INSERT INTO holds (event_id, user_id, status, created_at, expires_at)
       VALUES ($1, $2, 'confirmed', now(), now() + interval '10 minutes') RETURNING id`,
      [eventId, uniqueId('user')],
    );
    await db.query(`INSERT INTO hold_seats SELECT $1, $2, unnest($3::text[]), $4`, [rows[0].id, eventId, seatIds, live]);
    await db.query(`INSERT INTO bookings (hold_id) VALUES ($1)`, [rows[0].id]);
  }

  test('counts booked seats, each seat once', async () => {
    await forceBooking(['B-4-7', 'B-4-8'], true);
    await forceBooking(['C-1-1'], true);
    expect(await seats()).toEqual({ booked: 3, doubleBooked: 0 });
  });

  test('finds seats that were booked twice, even when "live" hides it from the database constraint', async () => {
    await forceBooking(['B-4-7', 'B-4-8', 'B-4-9'], true);
    await forceBooking(['B-4-7', 'B-4-8'], false);
    expect(await seats()).toEqual({ booked: 3, doubleBooked: 2 });
  });

  test('finds a booked seat that someone else holds (R1 covers holds too)', async () => {
    await forceBooking(['B-4-7'], false);
    expect((await hold(eventId, uniqueId('sara'), ['B-4-7'])).status).toBe(201);
    expect(await seats()).toEqual({ booked: 1, doubleBooked: 1 });
  });

  test('gives the 95th percentile: 95 of 100 requests were at least this fast', () => {
    const upTo = (n: number) => Array.from({ length: n }, (_, i) => n - i); // not sorted
    expect(percentile95(upTo(100))).toBe(95);
    expect(percentile95(upTo(20))).toBe(19);
    expect(percentile95([7])).toBe(7);
    expect(percentile95([9, 10, 100])).toBe(100); // by size, not alphabetically
  });

  test('100 users: the database agrees with what the users were told', async () => {
    const { replies, confirmedSeats } = await simulateUsers(PROXY, eventId, 100);
    expect(await seats()).toEqual({ booked: confirmedSeats, doubleBooked: 0 });
    expect(confirmedSeats).toBeGreaterThan(0);

    // Everyone looks at the seat map and tries once. Whoever gets a hold also sends a confirm.
    const { rows } = await db.query(`SELECT count(*)::int AS holds FROM holds WHERE event_id = $1`, [eventId]);
    expect(replies).toHaveLength(100 + 100 + rows[0].holds);
    const errors = replies.flatMap((reply) => reply.error ?? []);
    expect(errors).toEqual(Array(100 - rows[0].holds).fill('SEAT_UNAVAILABLE'));
    expect(replies.every((reply) => reply.ms > 0)).toBe(true);
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  test('a server that cannot be reached is a failed request, not a crash of the script', async () => {
    const { replies } = await simulateUsers('http://proxy:9', eventId, 1);
    expect(replies).toEqual([{ ms: expect.any(Number), error: 'NO_ANSWER' }]);
  });
});
