import { DataSource } from 'typeorm';
import { readMigrateConfig } from './config/config';
import { createEvent } from './modules/events/infrastructure/create-event';
import { databaseOptions } from './infrastructure/database/database-options';

/** Runs once in its own container, before the API and the workers start. Safe to run again. */
async function migrate(): Promise<void> {
  const db = await new DataSource(databaseOptions('migrate', readMigrateConfig().databaseUrl)).initialize();
  const applied = await db.runMigrations();
  await db.transaction((tx) =>
    createEvent(tx, {
      id: 'summer-concert',
      name: 'Summer Concert',
      localStart: '2027-06-20 20:00',
      timezone: 'Asia/Amman',
    }),
  );
  await db.destroy();
  console.log(`Database ready (${applied.length} new migrations)`);
}

migrate().catch((error) => {
  console.error('Migration failed', error);
  process.exit(1);
});
