import { randomUUID } from 'node:crypto';
import { DataSource } from 'typeorm';
import { readLoadConfig } from '../../src/config/config';
import { createEvent } from '../../src/modules/events/infrastructure/create-event';
import { databaseOptions } from '../../src/infrastructure/database/database-options';
import { countSeats, percentile95 } from './load-report';
import { simulateUsers } from './simulate-users';

const USERS = 1_000;

/**
 * The load script: "npm run load". All users start at the same moment, because that is the hardest case:
 * spread over a few seconds, almost nobody competes for the same seat.
 * It makes its own event, so it can run again and again.
 */
async function load(): Promise<void> {
  const { apiUrl, databaseUrl } = readLoadConfig();
  const db = await new DataSource(databaseOptions('load', databaseUrl)).initialize();
  const eventId = `load-${randomUUID()}`;
  await db.transaction((tx) =>
    createEvent(tx, { id: eventId, name: 'Load test', localStart: '2027-06-20 20:00', timezone: 'Asia/Amman' }),
  );
  console.log(`${USERS} users want 1 to 4 of 500 seats, all at the same moment ...\n`);

  const start = performance.now();
  const { replies, confirmedSeats } = await simulateUsers(apiUrl, eventId, USERS);
  const seconds = (performance.now() - start) / 1_000;
  const { booked, doubleBooked } = await countSeats(db, eventId);
  await db.destroy();

  const failures = new Map<string, number>();
  for (const { error } of replies) if (error) failures.set(error, (failures.get(error) ?? 0) + 1);
  const failed = [...failures.values()].reduce((sum, count) => sum + count, 0);

  print('Seats booked', booked);
  print('Double bookings (from the database)', doubleBooked);
  print(`Failed requests, out of ${replies.length}`, failed);
  for (const [code, count] of failures) print(`  ${code}`, count);
  print('95th percentile response time', `${Math.round(percentile95(replies.map((reply) => reply.ms)))} ms`);
  print('Total run time', `${seconds.toFixed(1)} s`);

  if (doubleBooked > 0) throw new Error('Some seats were booked twice');
  const unexpected = [...failures.keys()].filter((code) => code !== 'SEAT_UNAVAILABLE'); // losing a race is normal
  if (unexpected.length > 0) throw new Error(`Unexpected errors: ${unexpected.join(', ')}`);
  if (booked !== confirmedSeats) throw new Error(`Users were told that ${confirmedSeats} seats are booked`);
}

function print(label: string, value: number | string): void {
  console.log(label.padEnd(38), String(value).padStart(8));
}

load().catch((error) => {
  console.error(`\nFAILED: ${error instanceof Error ? error.message : error}`);
  process.exit(1);
});
