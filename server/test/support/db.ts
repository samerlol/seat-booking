import { randomUUID } from 'node:crypto';
import { Pool } from 'pg';
import { createEvent } from '../../src/modules/events/infrastructure/create-event';

export function connect(): Pool {
  return new Pool({ connectionString: process.env.DATABASE_URL, application_name: 'test' });
}

/** Unique on every run, so tests never depend on what an earlier run left behind. */
export function uniqueId(prefix: string): string {
  return `${prefix}-${randomUUID()}`;
}

/** Creates a new event with 500 free seats and returns its id. */
export async function newEvent(db: Pool): Promise<string> {
  const id = uniqueId('test');
  await createEvent(
    { query: async (sql: string, values?: unknown[]) => (await db.query(sql, values)).rows },
    { id, name: 'Test event', localStart: '2027-06-20 20:00', timezone: 'Asia/Amman' },
  );
  return id;
}
