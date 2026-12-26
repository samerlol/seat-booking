import type { Pool } from 'pg';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate } from './support/gate';
import { cancel, hold, me, seatStatus } from './support/holds';
import { join, offers, sellOut, waitUntilServed } from './support/waitlist';
import { waitUntil } from './support/wait';

describe('T3: a worker crashes while it gives released seats to the waitlist', () => {
  let db: Pool;
  let eventId: string;
  let holdId: string;
  let omar: string;
  let entries: Record<'sara' | 'ali' | 'huda', { user: string; entryId: string }>;

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());

  // A sold-out section where Omar holds the last 2 seats, and 3 people wait for 1 seat each.
  beforeEach(async () => {
    eventId = await newEvent(db);
    omar = uniqueId('omar');
    holdId = (await hold(eventId, omar, ['B-10-9', 'B-10-10'])).body.holdId;
    await sellOut(eventId, 'B', ['B-10-9', 'B-10-10']);
    entries = {} as typeof entries;
    for (const name of ['sara', 'ali', 'huda'] as const) {
      const user = uniqueId(name);
      entries[name] = { user, entryId: (await join(eventId, user, 'B', 1)).body.entryId };
    }
  });

  /** Waits until a real worker is stuck in the given statement, then kills its database connection. */
  async function crashWorkerDuring(statement: string): Promise<void> {
    let pid = 0;
    await waitUntil(`a worker to be stuck in: ${statement}`, async () => {
      const { rows } = await db.query(
        `SELECT pid, application_name, query FROM pg_stat_activity
         WHERE application_name LIKE 'worker%' AND wait_event_type = 'Lock'`,
      );
      pid = rows.find((row) => row.query.startsWith(statement))?.pid ?? 0;
      return { done: pid !== 0, saw: rows };
    });
    await db.query(`SELECT pg_terminate_backend($1)`, [pid]);
    await waitUntil('the connection to be gone', async () => {
      const { rows } = await db.query(`SELECT 1 FROM pg_stat_activity WHERE pid = $1`, [pid]);
      return { done: rows.length === 0, saw: pid };
    });
  }

  async function expectTwoOffersAndOneWaiting(): Promise<void> {
    await waitUntilServed(db, eventId);
    const result = await offers(db, eventId); // also fails if someone has two offers
    expect(Object.keys(result).sort()).toEqual([entries.sara.user, entries.ali.user].sort());
    expect(Object.values(result).flat().sort()).toEqual(['B-10-10', 'B-10-9']);
    expect((await me(entries.huda.user)).waitlist).toMatchObject([{ status: 'waiting', position: 1 }]);
    expect(await findProblems(db, eventId)).toEqual([]);
  }

  test('right after its first write, three times in a row', async () => {
    // Workers can still read the waitlist and insert the offer's hold, but not mark the entry as offered.
    const gate = await closeGate(db, `LOCK TABLE waitlist_entries IN SHARE MODE`, []);
    try {
      await cancel(holdId, omar);
      for (let crash = 0; crash < 3; crash++) await crashWorkerDuring('UPDATE waitlist_entries');
      expect(await offers(db, eventId)).toEqual({}); // nothing is left of the three attempts
      expect(await seatStatus(eventId, 'B-10-9')).toBe('held'); // and the seats did not go on sale
    } finally {
      await gate.open();
    }
    await expectTwoOffersAndOneWaiting();
  });

  test('between the first offer and the second', async () => {
    const gate = await closeGate(db, `SELECT 1 FROM waitlist_entries WHERE id = $1 FOR UPDATE`, [entries.ali.entryId]);
    try {
      await cancel(holdId, omar);
      await crashWorkerDuring('SELECT 1 FROM waitlist_entries');
      expect(Object.keys(await offers(db, eventId))).toEqual([entries.sara.user]); // the first offer is safe
    } finally {
      await gate.open();
    }
    await expectTwoOffersAndOneWaiting();
  });
});
