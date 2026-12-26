import type { Pool } from 'pg';
import { waitUntil } from './wait';

/**
 * Makes requests overlap for certain. The test takes a lock that the requests need, waits until
 * Postgres shows them blocked, and only then lets go. `sql` takes the lock.
 */
export async function closeGate(db: Pool, sql: string, values: unknown[]) {
  const client = await db.connect();
  await client.query('BEGIN');
  await client.query(sql, values);
  let open = false;
  return {
    async open() {
      if (open) return;
      open = true;
      await client.query('COMMIT');
      client.release();
    },
  };
}

/**
 * Waits until services have at least this many transactions blocked on a lock.
 * A name also matches as a beginning: 'worker' counts worker-1 and worker-2 together.
 */
export async function waitUntilBlocked(db: Pool, expected: Record<string, number>): Promise<void> {
  await waitUntil(`blocked transactions ${JSON.stringify(expected)}`, async () => {
    const { rows } = await db.query(
      `SELECT application_name AS name FROM pg_stat_activity WHERE wait_event_type = 'Lock'`,
    );
    const blocked = rows.map((row) => row.name as string);
    const done = Object.entries(expected).every(
      ([name, count]) => blocked.filter((service) => service.startsWith(name)).length >= count,
    );
    return { done, saw: blocked };
  });
}
