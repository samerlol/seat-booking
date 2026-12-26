import type { Pool } from 'pg';
import { API_1, API_2 } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { hold } from './support/holds';

describe('T5: the same hold request is sent twice with the same key, at the same moment', () => {
  let db: Pool;
  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());

  test('one hold exists, and both responses are identical', async () => {
    const eventId = await newEvent(db);
    const [sara, key] = [uniqueId('sara'), uniqueId('key')];
    const gate = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = 'B-4-7' FOR UPDATE`, [eventId]);
    try {
      const requests = [API_1, API_2].map((api) => hold(eventId, sara, ['B-4-7'], api, key));
      // One of them waits for the seat. The other one waits for the key.
      await waitUntilBlocked(db, { 'api-1': 1, 'api-2': 1 });
      await gate.open();
      const [first, second] = await Promise.all(requests);
      expect([first!.status, second!.status]).toEqual([201, 201]);
      expect(second!.text).toBe(first!.text); // every byte
      expect(second!.headers.get('Content-Type')).toBe(first!.headers.get('Content-Type'));
    } finally {
      await gate.open();
    }

    const { rows } = await db.query(`SELECT count(*)::int AS holds FROM holds WHERE event_id = $1`, [eventId]);
    expect(rows[0].holds).toBe(1);
    expect(await findProblems(db, eventId)).toEqual([]);

    // Together they used one of Sara's 10 requests per minute, so 9 more are accepted.
    const more = [];
    for (let i = 0; i < 10; i++) more.push((await hold(eventId, sara, ['A-1-1'])).status);
    expect(more).toEqual([...Array(9).fill(409), 429]);
  });
});
