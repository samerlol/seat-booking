import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { Pool } from 'pg';
import { connect } from './support/db';

const run = promisify(execFile);

describe('the seeded event', () => {
  let db: Pool;

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());

  test('is "Summer Concert", 20 June 2027 at 20:00 in Amman', async () => {
    const { rows } = await db.query(
      `SELECT name, timezone, starts_at, to_char(starts_at AT TIME ZONE timezone, 'YYYY-MM-DD HH24:MI') AS local_start
       FROM events WHERE id = 'summer-concert'`,
    );
    expect(rows).toEqual([
      {
        name: 'Summer Concert',
        timezone: 'Asia/Amman',
        starts_at: new Date('2027-06-20T17:00:00Z'),
        local_start: '2027-06-20 20:00',
      },
    ]);
  });

  test('has sections A to E, each with 10 rows of 10 seats', async () => {
    const { rows } = await db.query(
      `SELECT section, count(*)::int AS seats, min(row) AS first_row, max(row) AS last_row,
              min(number) AS first_number, max(number) AS last_number
       FROM seats WHERE event_id = 'summer-concert' GROUP BY section ORDER BY section`,
    );
    expect(rows).toEqual(
      ['A', 'B', 'C', 'D', 'E'].map((section) => ({
        section,
        seats: 100,
        first_row: 1,
        last_row: 10,
        first_number: 1,
        last_number: 10,
      })),
    );
  });

  test('has seat ids that match their section, row and number', async () => {
    const { rows } = await db.query(
      `SELECT id FROM seats WHERE event_id = 'summer-concert' AND id <> section || '-' || row || '-' || number`,
    );
    expect(rows).toEqual([]);
  });

  test('is not changed when the migrations and the seed run again', async () => {
    const snapshot = async () =>
      (
        await db.query(
          `SELECT (SELECT count(*)::int FROM events WHERE id = 'summer-concert') AS events,
                  (SELECT count(*)::int FROM seats WHERE event_id = 'summer-concert') AS seats,
                  (SELECT count(*)::int FROM migrations) AS migrations`,
        )
      ).rows[0];
    const before = await snapshot();
    await run('node', ['dist/main.migrate.js']);
    expect(await snapshot()).toEqual(before);
    expect(before).toMatchObject({ events: 1, seats: 500 });
  });
});
