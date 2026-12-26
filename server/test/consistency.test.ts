import type { Pool } from 'pg';
import { findProblems } from './support/consistency';
import { connect, newEvent } from './support/db';

// Every race test relies on this check, so it has to notice real damage.
describe('the consistency check', () => {
  let db: Pool;
  let eventId: string;

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
  beforeEach(async () => {
    eventId = await newEvent(db);
  });

  async function hold(user: string, status: string, seatId: string, live: boolean) {
    const { rows } = await db.query(
      `INSERT INTO holds (event_id, user_id, status, created_at, expires_at)
       VALUES ($1, $2, $3, now(), now() + interval '10 minutes') RETURNING id`,
      [eventId, user, status],
    );
    await db.query(`INSERT INTO hold_seats VALUES ($1, $2, $3, $4)`, [rows[0].id, eventId, seatId, live]);
    return rows[0].id;
  }

  test('finds nothing wrong with a new event', async () => {
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  test('finds a double booking, even when "live" hides it from the database constraint', async () => {
    for (const user of ['sara', 'omar']) {
      const holdId = await hold(user, 'confirmed', 'B-4-7', user === 'sara');
      await db.query(`INSERT INTO bookings (hold_id) VALUES ($1)`, [holdId]);
    }
    await db.query(`UPDATE seats SET status = 'booked' WHERE event_id = $1 AND id = 'B-4-7'`, [eventId]);
    expect(await findProblems(db, eventId)).toContain('seat B-4-7 belongs to 2 holds');
  });

  test('finds a held seat that nobody holds', async () => {
    await db.query(`UPDATE seats SET status = 'held' WHERE event_id = $1 AND id = 'B-4-7'`, [eventId]);
    expect(await findProblems(db, eventId)).toEqual(['seat B-4-7 is held, but its hold is missing']);
  });

  test('finds an active hold whose seat is still for sale', async () => {
    await hold('sara', 'active', 'B-4-7', true);
    expect(await findProblems(db, eventId)).toEqual(['seat B-4-7 is free, but its hold is active']);
  });

  test('finds a confirmed hold without a booking', async () => {
    const holdId = await hold('sara', 'confirmed', 'B-4-7', true);
    await db.query(`UPDATE seats SET status = 'booked' WHERE event_id = $1 AND id = 'B-4-7'`, [eventId]);
    expect(await findProblems(db, eventId)).toEqual([`hold ${holdId} is confirmed and has 0 bookings`]);
  });
});
