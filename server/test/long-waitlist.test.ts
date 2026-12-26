import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Pool } from 'pg';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { cancel, hold } from './support/holds';
import { offers, sellOut, waitUntilServed } from './support/waitlist';

// Jest can't load files that use NestJS, so this runs the compiled repository in its own process.
const READ_WAITLIST = `
  const { Pool } = require('pg');
  const { WaitlistRepository } = require('./dist/modules/waitlist/infrastructure/waitlist.repository');
  const db = new Pool({ connectionString: process.env.DATABASE_URL });
  const tx = { query: async (sql, values) => (await db.query(sql, values)).rows };
  new WaitlistRepository().findEntriesThatFit(tx, { eventId: process.argv[1], section: 'B' }, 1).then((entries) => {
    console.log(JSON.stringify(entries.map((entry) => entry.userId)));
    return db.end();
  });`;

describe('a long waitlist', () => {
  let db: Pool;
  let eventId: string;

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
  beforeEach(async () => {
    eventId = await newEvent(db);
  });
  afterEach(async () => {
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  /** Puts person-1, person-2 and so on into the waitlist of section B, for 1 seat each. */
  const addPeople = (count: number) =>
    db.query(
      `INSERT INTO waitlist_entries (event_id, user_id, section, count)
       SELECT $1, 'person-' || n || '-' || $1, 'B', 1 FROM generate_series(1, $2::int) n ORDER BY n`,
      [eventId, count],
    );
  const person = (n: number) => `person-${n}-${eventId}`;

  test('is read 20 people at a time, in the order they joined', async () => {
    await addPeople(1_000);
    const { stdout } = await promisify(execFile)('node', ['-e', READ_WAITLIST, eventId]);
    expect(JSON.parse(stdout)).toEqual(Array.from({ length: 20 }, (_, i) => person(i + 1)));
  });

  test('nobody is passed over between two groups: when the first 21 leave at the last moment, number 22 gets the offer', async () => {
    const omar = uniqueId('omar');
    const { holdId } = (await hold(eventId, omar, ['B-4-7'])).body;
    await sellOut(eventId, 'B', ['B-4-7']);
    await addPeople(30);

    // The 21 are leaving, but that is not committed yet. So a worker still reads them as waiting, and then waits for them.
    const gate = await closeGate(
      db,
      `UPDATE waitlist_entries SET status = 'cancelled' WHERE event_id = $1 AND split_part(user_id, '-', 2)::int <= 21`,
      [eventId],
    );
    try {
      await cancel(holdId, omar);
      await waitUntilBlocked(db, { worker: 1 });
    } finally {
      await gate.open();
    }
    await waitUntilServed(db, eventId);
    expect(await offers(db, eventId)).toEqual({ [person(22)]: ['B-4-7'] });
  });
});
