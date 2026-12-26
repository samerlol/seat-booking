import { setTimeout as pause } from 'node:timers/promises';
import type { Pool } from 'pg';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate } from './support/gate';
import { hold, holdStatus, waitUntilEnded } from './support/holds';

test('one stuck hold does not keep the sweep from the others', async () => {
  const db: Pool = connect();
  try {
    const eventId = await newEvent(db);
    const [stuck, other] = await Promise.all(
      ['A-1-1', 'B-1-1'].map(async (seat) => (await hold(eventId, uniqueId('user'), [seat])).body.holdId as string),
    );
    // Whoever ends the hold on A-1-1 needs this lock first.
    const gate = await closeGate(db, `SELECT 1 FROM sections WHERE event_id = $1 AND section = 'A' FOR UPDATE`, [eventId]);
    try {
      // Both are overdue from the same moment on, and the stuck one is older. Their jobs are still 10 minutes away.
      await db.query(
        `UPDATE holds SET expires_at = now() - CASE id WHEN $2::uuid THEN interval '2 s' ELSE interval '1 s' END WHERE event_id = $1`,
        [eventId, stuck],
      );
      const ended = await Promise.race([waitUntilEnded(db, other!).then(() => 'ended'), pause(3_000, 'still active')]);
      expect(ended).toBe('ended');
      expect(await holdStatus(db, stuck!)).toBe('active');
    } finally {
      await gate.open();
    }
    await waitUntilEnded(db, stuck!);
    expect(await findProblems(db, eventId)).toEqual([]);
  } finally {
    await db.end();
  }
});
