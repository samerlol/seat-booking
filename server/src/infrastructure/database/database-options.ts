import type { DataSourceOptions } from 'typeorm';
import { CreateSchema1798243200000 } from './migrations/1798243200000-create-schema';
import { IndexHoldsByUser1798329600000 } from './migrations/1798329600000-index-holds-by-user';
import { IndexWaitlistByUser1798416000000 } from './migrations/1798416000000-index-waitlist-by-user';
import { CreateAppUser1798502400000 } from './migrations/1798502400000-create-app-user';
import { IndexIdempotencyKeysByAge1798588800000 } from './migrations/1798588800000-index-idempotency-keys-by-age';

/**
 * How long the API and the workers wait for the database, in milliseconds. Without this, a few requests for one
 * stuck seat would use every connection and stop everyone else. Migrations have no limits, because they can take long.
 */
export const SERVICE_LIMITS = {
  connectionTimeoutMillis: 5_000, // for a free connection
  lock_timeout: 3_000,
  statement_timeout: 5_000,
};

/** `applicationName` shows up in pg_stat_activity, so we can see who holds or waits for a lock. */
export function databaseOptions(
  applicationName: string,
  databaseUrl: string,
  limits: Partial<typeof SERVICE_LIMITS> = {},
): DataSourceOptions {
  return {
    type: 'postgres',
    url: databaseUrl,
    synchronize: false, // tables only change through migrations
    migrationsRun: false, // migrations only run in the "migrate" container
    migrations: [
      CreateSchema1798243200000,
      IndexHoldsByUser1798329600000,
      IndexWaitlistByUser1798416000000,
      CreateAppUser1798502400000,
      IndexIdempotencyKeysByAge1798588800000,
    ],
    poolSize: 10,
    extra: {
      application_name: applicationName,
      // If a process freezes in the middle of a transaction, Postgres ends it and frees its locks.
      idle_in_transaction_session_timeout: 10_000,
      ...limits,
    },
  };
}
