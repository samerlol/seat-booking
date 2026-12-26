import type { Pool } from 'pg';
import { DataSource } from 'typeorm';
import { databaseOptions } from '../src/infrastructure/database/database-options';
import { CreateAppUser1798502400000 } from '../src/infrastructure/database/migrations/1798502400000-create-app-user';
import { API_1, API_2 } from './support/api';
import { connect } from './support/db';
import { waitUntil } from './support/wait';

const PROGRAMS = ['api-1', 'api-2', 'worker-1', 'worker-2'];

describe('the database user of the API and the workers', () => {
  let db: Pool;
  let user: string;

  beforeAll(async () => {
    db = connect();
    // A program that did nothing for 10 seconds has no open connection. Asking for its health opens one.
    await Promise.all([API_1, API_2].map((api) => fetch(`${api}/health`)));
    await waitUntil('a connection from each program', async () => {
      const names = (await connections()).map(({ program }) => program);
      return { done: PROGRAMS.every((name) => names.includes(name)), saw: names };
    });
    user = (await connections())[0]!.user;
  });
  afterAll(() => db.end());

  async function connections(): Promise<{ program: string; user: string; superuser: boolean }[]> {
    const { rows } = await db.query(
      `SELECT DISTINCT application_name AS program, usename AS "user", rolsuper AS superuser
       FROM pg_stat_activity JOIN pg_roles ON rolname = usename
       WHERE application_name = ANY($1) ORDER BY application_name`,
      [PROGRAMS],
    );
    return rows;
  }

  /** Runs statements as the user that the API has, and takes everything back. `before` runs as the owner. */
  async function asApi(statement: string, before = 'SELECT 1'): Promise<void> {
    const client = await db.connect();
    try {
      await client.query('BEGIN');
      await client.query(before);
      await client.query(`SET LOCAL ROLE ${client.escapeIdentifier(user)}`);
      await client.query(statement);
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  }

  test('is seats_app, which is not a superuser', async () => {
    expect(await connections()).toEqual(PROGRAMS.map((program) => ({ program, user: 'seats_app', superuser: false })));
  });

  test.each([
    'CREATE TABLE mine (id integer)',
    'ALTER TABLE seats ADD COLUMN extra integer',
    'ALTER TABLE hold_seats DROP CONSTRAINT hold_seats_pkey',
    'CREATE INDEX extra ON seats (status)',
    'DROP INDEX one_live_hold_per_seat',
    'DROP TABLE bookings',
    'TRUNCATE bookings',
    `INSERT INTO migrations (timestamp, name) VALUES (1, 'Fake')`,
    `UPDATE migrations SET name = 'Fake'`,
    'DELETE FROM migrations',
    'CREATE ROLE another',
  ])('cannot do this: %s', async (statement) => {
    await expect(asApi(statement)).rejects.toMatchObject({ code: '42501' }); // insufficient_privilege
  });

  test('can read and write rows in a table that a later migration adds', async () => {
    await asApi(
      `INSERT INTO later (name) VALUES ('a'); UPDATE later SET name = 'b'; SELECT * FROM later FOR UPDATE; DELETE FROM later`,
      'CREATE TABLE later (id bigint GENERATED ALWAYS AS IDENTITY, name text)',
    );
  });

  test('its migration can be undone and repeated, without taking the user away from another database', async () => {
    const name = `seats_copy_${Date.now()}`;
    await db.query(`CREATE DATABASE ${name}`);
    const url = new URL(process.env.DATABASE_URL!);
    url.pathname = name;
    const copy = await new DataSource(databaseOptions('test', url.href)).initialize();
    const migration = new CreateAppUser1798502400000();
    const runner = copy.createQueryRunner();
    const rights = async (from: { query(sql: string): Promise<any> }) => {
      const answer = await from.query(
        `SELECT has_table_privilege('seats_app', 'seats', 'UPDATE') AS rows,
                (SELECT count(*)::int FROM pg_default_acl) AS "laterTables"`,
      );
      return (answer.rows ?? answer)[0];
    };
    try {
      await copy.runMigrations(); // the user exists already, from the real database
      expect(await rights(copy)).toEqual({ rows: true, laterTables: 1 });
      await migration.down(runner);
      expect(await rights(copy)).toEqual({ rows: false, laterTables: 0 });
      expect(await rights(db)).toEqual({ rows: true, laterTables: 1 });
      await migration.up(runner);
      await migration.up(runner);
      expect(await rights(copy)).toEqual({ rows: true, laterTables: 1 });
    } finally {
      await runner.release();
      await copy.destroy();
      await db.query(`DROP DATABASE ${name}`);
    }
  });
});
