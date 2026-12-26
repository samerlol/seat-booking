import type { DataSourceOptions } from 'typeorm';
import { CreateSchema1798243200000 } from './migrations/1798243200000-create-schema';
import { IndexHoldsByUser1798329600000 } from './migrations/1798329600000-index-holds-by-user';
import { IndexWaitlistByUser1798416000000 } from './migrations/1798416000000-index-waitlist-by-user';
import { IndexIdempotencyKeysByAge1798588800000 } from './migrations/1798588800000-index-idempotency-keys-by-age';

/** `applicationName` shows up in pg_stat_activity, so we can see who holds or waits for a lock. */
export function databaseOptions(applicationName: string, databaseUrl: string): DataSourceOptions {
  return {
    type: 'postgres',
    url: databaseUrl,
    synchronize: false, // tables only change through migrations
    migrationsRun: false, // migrations only run in the "migrate" container
    migrations: [
      CreateSchema1798243200000,
      IndexHoldsByUser1798329600000,
      IndexWaitlistByUser1798416000000,
      IndexIdempotencyKeysByAge1798588800000,
    ],
    poolSize: 10,
    extra: {
      application_name: applicationName,
      // If a process freezes in the middle of a transaction, Postgres ends it and frees its locks.
      idle_in_transaction_session_timeout: 10_000,
    },
  };
}
