import type { Pool } from 'pg';
import { connect, uniqueId } from './support/db';
import { closeGate } from './support/gate';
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
    await saveKey('reused', '25 hours');
    // What a request does when it takes over an old key. To everyone else the row still looks 25 hours old.
    const request = await closeGate(
      db,
      `UPDATE idempotency_keys SET created_at = clock_timestamp() WHERE user_id = $1 AND key = 'reused'`,
      [user],
    );
    try {
      await saveKey('other', '25 hours');
      await waitUntilGone('other'); // so the workers did look, and went around the locked one
    } finally {
      await request.open();
    }
    await saveKey('next', '25 hours');
    await waitUntilGone('next');
    expect(await keys()).toEqual(['reused']);
  });
});
