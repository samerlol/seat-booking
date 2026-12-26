import type { Pool } from 'pg';
import { connect, newEvent, uniqueId } from './support/db';
import { hold, me } from './support/holds';

describe('GET /me', () => {
  let db: Pool;
  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());

  test('is empty for a new user', async () => {
    expect(await me(uniqueId('new'))).toEqual({
      activeHold: null,
      bookings: [],
      waitlist: [],
      serverTime: expect.any(String),
    });
  });

  test('shows the active hold, with its seats in order', async () => {
    const sara = uniqueId('sara');
    const { body } = await hold(await newEvent(db), sara, ['B-4-10', 'B-4-9']);
    expect((await me(sara)).activeHold).toEqual({
      holdId: body.holdId,
      seatIds: ['B-4-9', 'B-4-10'],
      expiresAt: body.expiresAt,
      fromWaitlist: false,
    });
  });

  test('gives the time of the database, for the countdown', async () => {
    const { rows } = await db.query('SELECT clock_timestamp() AS now');
    const difference = new Date((await me('sara')).serverTime).getTime() - rows[0].now.getTime();
    expect(Math.abs(difference)).toBeLessThan(1_000);
  });
});
