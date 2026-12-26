import type { Pool } from 'pg';
import { API_1, API_2, send } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';

describe('T1: 200 users want the same seat at the same moment', () => {
  let db: Pool;
  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());

  test('exactly one gets 201 and the other 199 get 409', async () => {
    const eventId = await newEvent(db);
    const gate = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = 'B-4-7' FOR UPDATE`, [eventId]);
    try {
      const requests = Array.from({ length: 200 }, (_, i) =>
        send('POST', `${i % 2 === 0 ? API_1 : API_2}/events/${eventId}/holds`, {
          user: uniqueId('user'),
          body: { seatIds: ['B-4-7'] },
        }),
      );
      // Each API has 10 database connections. All 20 now wait for this one seat.
      await waitUntilBlocked(db, { 'api-1': 10, 'api-2': 10 });
      await gate.open();

      const outcomes: Record<string, number> = {};
      for (const reply of await Promise.all(requests)) {
        const outcome = `${reply.status} ${reply.body.error?.code ?? 'held'}`;
        outcomes[outcome] = (outcomes[outcome] ?? 0) + 1;
      }
      expect(outcomes).toEqual({ '201 held': 1, '409 SEAT_UNAVAILABLE': 199 });
    } finally {
      await gate.open();
    }

    const { rows } = await db.query(`SELECT count(*)::int AS holds FROM hold_seats WHERE event_id = $1`, [eventId]);
    expect(rows[0].holds).toBe(1);
    expect(await findProblems(db, eventId)).toEqual([]);
  });
});
