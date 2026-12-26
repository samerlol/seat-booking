import { setTimeout as pause } from 'node:timers/promises';
import type { Pool } from 'pg';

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

/** Waits until each named service has at least this many transactions blocked on a lock. */
export async function waitUntilBlocked(db: Pool, expected: Record<string, number>): Promise<void> {
  const deadline = Date.now() + 10_000;
  for (;;) {
    const { rows } = await db.query(
      `SELECT application_name AS name, count(*)::int AS blocked
       FROM pg_stat_activity WHERE wait_event_type = 'Lock' GROUP BY application_name`,
    );
    const blocked = Object.fromEntries(rows.map((row) => [row.name, row.blocked]));
    if (Object.entries(expected).every(([name, count]) => (blocked[name] ?? 0) >= count)) return;
    if (Date.now() > deadline) {
      throw new Error(`Expected blocked: ${JSON.stringify(expected)}, but got: ${JSON.stringify(blocked)}`);
    }
    await pause(5); // between two looks at the condition
  }
}
