import type { Pool } from 'pg';
import { API_1 } from './support/api';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { hold } from './support/holds';
import { waitUntil } from './support/wait';

describe('the workers delete old idempotency keys', () => {
  let db: Pool;
  let user: string;

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
  beforeEach(() => {
    user = uniqueId('sara');
  });

  const saveKey = (key: string, age: string) =>
    db.query(
      `INSERT INTO idempotency_keys VALUES ($1, $2, 'fingerprint', 201, '{}', clock_timestamp() - $3::interval)`,
      [user, key, age],
    );
  const keys = async () =>
    (await db.query(`SELECT key FROM idempotency_keys WHERE user_id = $1 ORDER BY key`, [user])).rows.map((row) => row.key);
  const waitUntilGone = (key: string) =>
    waitUntil(`the key "${key}" to be deleted`, async () => {
      const saw = await keys();
      return { done: !saw.includes(key), saw };
    });

  test('after 24 hours, and not a minute earlier', async () => {
    await saveKey('23:59', '23 hours 59 minutes');
    await saveKey('24:00', '24 hours');
    await saveKey('25:00', '25 hours');
    await waitUntilGone('25:00');
    await waitUntilGone('24:00');
    expect(await keys()).toEqual(['23:59']);
  });

  test('but not a key that is being used again at this moment', async () => {
    const eventId = await newEvent(db);
    const first = await hold(eventId, user, [], API_1, 'today');
    expect(first.status).toBe(400);

    // The request waits for the key first. So the workers can't delete the old row before the request takes it over.
    const age = await closeGate(
      db,
      `UPDATE idempotency_keys SET created_at = created_at - interval '25 hours' WHERE user_id = $1 AND key = 'today'`,
      [user],
    );
    const seat = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = 'B-4-7' FOR UPDATE`, [eventId]);
    try {
      const again = hold(eventId, user, ['B-4-7'], API_1, 'today');
      await waitUntilBlocked(db, { 'api-1': 1 });
      await age.open();
      await waitUntil('the request to wait for the seat', async () => {
        const { rows } = await db.query(
          `SELECT query FROM pg_stat_activity WHERE application_name = 'api-1' AND wait_event_type = 'Lock'`,
        );
        return { done: rows.some((row) => row.query.includes('FROM seats')), saw: rows };
      });

      // The old row still looks 25 hours old to everyone else. The workers delete another key and go around this one.
      await saveKey('yesterday', '25 hours');
      await waitUntilGone('yesterday');
      await seat.open();
      const reply = await again;
      expect(reply.status).toBe(201);
      expect((await hold(eventId, user, ['B-4-7'], API_1, 'today')).text).toBe(reply.text);
    } finally {
      await age.open();
      await seat.open();
    }
    expect(await keys()).toEqual(['today']);
  });
});
