import type { Pool } from 'pg';
import { connect, uniqueId } from './support/db';

// The code should never reach these limits. They are the safety net for when it has a bug.
describe('database constraints', () => {
  let db: Pool;
  let eventId: string;

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());

  beforeEach(async () => {
    eventId = uniqueId('schema');
    await db.query(`INSERT INTO events (id, name, starts_at, timezone) VALUES ($1, 'Test', now(), 'UTC')`, [eventId]);
    await db.query(`INSERT INTO sections (event_id, section) VALUES ($1, 'A')`, [eventId]);
    await db.query(
      `INSERT INTO seats (event_id, id, section, row, number) VALUES ($1, 'A-1-1', 'A', 1, 1), ($1, 'A-1-2', 'A', 1, 2)`,
      [eventId],
    );
  });

  async function insertHold(userId: string, status = 'active', entryId: string | null = null): Promise<string> {
    const { rows } = await db.query(
      `INSERT INTO holds (event_id, user_id, status, created_at, expires_at, waitlist_entry_id)
       VALUES ($1, $2, $3, now(), now() + interval '10 minutes', $4) RETURNING id`,
      [eventId, userId, status, entryId],
    );
    return rows[0].id;
  }

  function insertHoldSeat(holdId: string, seatId: string, live = true) {
    return db.query(`INSERT INTO hold_seats (hold_id, event_id, seat_id, live) VALUES ($1, $2, $3, $4)`, [
      holdId,
      eventId,
      seatId,
      live,
    ]);
  }

  async function insertEntry(userId: string, status = 'waiting'): Promise<string> {
    const { rows } = await db.query(
      `INSERT INTO waitlist_entries (event_id, user_id, section, count, status) VALUES ($1, $2, 'A', 1, $3) RETURNING id`,
      [eventId, userId, status],
    );
    return rows[0].id;
  }

  test('R1: a seat cannot belong to two live holds', async () => {
    await insertHoldSeat(await insertHold('sara'), 'A-1-1');
    const second = await insertHold('omar');
    await expect(insertHoldSeat(second, 'A-1-1')).rejects.toMatchObject({ constraint: 'one_live_hold_per_seat' });
  });

  test('R1: a released seat can be held again', async () => {
    await insertHoldSeat(await insertHold('sara', 'expired'), 'A-1-1', false);
    await expect(insertHoldSeat(await insertHold('omar'), 'A-1-1')).resolves.toBeDefined();
  });

  test('R2: a user cannot have two active holds for one event', async () => {
    await insertHold('sara');
    await expect(insertHold('sara')).rejects.toMatchObject({ constraint: 'one_active_hold_per_user' });
  });

  test('R2: a user can hold again after an earlier hold ended', async () => {
    await insertHold('sara', 'confirmed');
    await insertHold('sara', 'expired');
    await expect(insertHold('sara')).resolves.toBeDefined();
  });

  test('R5: a hold cannot become two bookings', async () => {
    const holdId = await insertHold('sara', 'confirmed');
    const book = () => db.query(`INSERT INTO bookings (hold_id) VALUES ($1)`, [holdId]);
    await book();
    await expect(book()).rejects.toMatchObject({ constraint: 'one_booking_per_hold' });
  });

  test('R7: a waitlist entry cannot get two offers, even after the first one expired', async () => {
    const entryId = await insertEntry('sara', 'offered');
    await insertHold('sara', 'expired', entryId);
    await expect(insertHold('sara', 'active', entryId)).rejects.toMatchObject({ constraint: 'one_offer_per_entry' });
  });

  test('a user cannot wait twice for one section, but can join again after an offer', async () => {
    await insertEntry('sara', 'offered');
    await insertEntry('sara');
    await expect(insertEntry('sara')).rejects.toMatchObject({ constraint: 'one_waiting_entry_per_section' });
  });

  test('R9: a user cannot save two responses under one key, but two users can use the same key', async () => {
    const key = uniqueId('key');
    const save = (userId: string) =>
      db.query(
        `INSERT INTO idempotency_keys (user_id, key, fingerprint, created_at) VALUES ($1, $2, 'x', now())`,
        [userId, key],
      );
    await save('sara');
    await save('omar');
    await expect(save('sara')).rejects.toMatchObject({ constraint: 'idempotency_keys_pkey' });
  });
});
