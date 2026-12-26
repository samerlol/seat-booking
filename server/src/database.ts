import type { DataSourceOptions } from 'typeorm';

/** `applicationName` shows up in pg_stat_activity, so we can see who holds or waits for a lock. */
export function databaseOptions(applicationName: string): DataSourceOptions {
  return {
    type: 'postgres',
    url: process.env.DATABASE_URL,
    synchronize: false, // tables only change through migrations
    migrationsRun: false, // migrations only run in the "migrate" container
    migrations: [],
    poolSize: 10,
    extra: {
      application_name: applicationName,
      // If a process freezes in the middle of a transaction, Postgres ends it and frees its locks.
      idle_in_transaction_session_timeout: 10_000,
    },
  };
}
