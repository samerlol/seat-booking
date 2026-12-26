import type { Pool } from 'pg';
import { API_1, API_2, send } from './support/api';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { cancel, confirm, hold, MOVE_EXPIRY } from './support/holds';
import { waitUntil } from './support/wait';

// Each API keeps its own copy of the map, so these tests ask api-1 directly.

let db: Pool;
let eventId: string;
let sara: string;
beforeAll(() => {
  db = connect();
});
afterAll(() => db.end());
beforeEach(async () => {
  eventId = await newEvent(db);
  sara = uniqueId('sara');
});

const getMap = (user: string) => send('GET', `${API_1}/events/${eventId}/seats`, { user });
async function seatsOf(user: string, seatIds: string[]): Promise<string[]> {
  const { body } = await getMap(user);
  return seatIds.map((id) => body.find((seat: any) => seat.seatId === id).status);
}
/** Nobody can read or change any seat until this gate opens. */
const lockAllSeats = () => closeGate(db, `LOCK TABLE seats IN ACCESS EXCLUSIVE MODE`, []);

test('50 people who ask at once share one query, so a slow seat map does not stop the rest of the API', async () => {
  const gate = await lockAllSeats();
  const maps = Array.from({ length: 50 }, () => getMap(uniqueId('user')));
  try {
    await waitUntilBlocked(db, { 'api-1': 1 });
    const event = send('GET', `${API_1}/events/${eventId}`, { user: sara });
    const tooLate = new Promise((resolve) => setTimeout(resolve, 2_000, 'no answer in 2 seconds').unref());
    expect(await Promise.race([event, tooLate])).toMatchObject({ status: 200 });
    const { rows } = await db.query(
      `SELECT count(*)::int AS queries FROM pg_stat_activity WHERE application_name = 'api-1' AND wait_event_type = 'Lock'`,
    );
    expect(rows[0].queries).toBe(1);
  } finally {
    await gate.open();
  }
  for (const map of await Promise.all(maps)) expect(map.body).toHaveLength(500);
});

test("a user's own changes show at once, also while everyone else still gets the older copy", async () => {
  const seats = ['B-4-7', 'B-4-8'];
  const stranger = uniqueId('stranger');
  let olderCopies = 0;
  /** `mine` is what Sara must see now, and `truth` is what a new copy would show to others. */
  async function expectMap(mine: string[], truth: string[]) {
    expect(await seatsOf(sara, seats)).toEqual(mine);
    // If a stranger, who asks later, still gets the old state, then Sara was served from that copy too.
    if ((await seatsOf(stranger, seats)).join() !== truth.join()) olderCopies++;
  }

  // The changes go through the other API, so api-1 can't know about them.
  for (let round = 0; round < 5; round++) {
    await seatsOf(stranger, seats); // makes a copy, if there is none
    const cancelled = await hold(eventId, sara, seats, API_2);
    await expectMap(['mine', 'mine'], ['held', 'held']);
    await cancel(cancelled.body.holdId, sara, API_2);
    await expectMap(['free', 'free'], ['free', 'free']);
  }

  // Sara's next request releases her overdue hold. One seat is free again, and the other is in the new hold.
  const expired = await hold(eventId, sara, seats, API_2);
  await expectMap(['mine', 'mine'], ['held', 'held']);
  await db.query(MOVE_EXPIRY, [expired.body.holdId, 0]);
  const last = await hold(eventId, sara, ['B-4-8'], API_2);
  await expectMap(['free', 'mine'], ['free', 'held']);
  await confirm(last.body.holdId, sara, API_2);
  await expectMap(['free', 'booked'], ['free', 'booked']);

  expect(olderCopies).toBeGreaterThan(0); // otherwise this test has shown nothing about the copy
});

test("a seat that is over for its owner is not theirs any more, even if someone else has it now", async () => {
  const omar = uniqueId('omar');
  const { holdId } = (await hold(eventId, sara, ['B-4-7'], API_2)).body;
  expect(await seatsOf(sara, ['B-4-7'])).toEqual(['mine']);
  await cancel(holdId, sara, API_2);
  await hold(eventId, omar, ['B-4-7'], API_2);
  expect(await seatsOf(sara, ['B-4-7'])).toEqual(['held']);
  expect(await seatsOf(omar, ['B-4-7'])).toEqual(['mine']);
});

test("someone else's change shows within 2 seconds", async () => {
  expect(await seatsOf(sara, ['B-4-7'])).toEqual(['free']);
  await hold(eventId, uniqueId('omar'), ['B-4-7'], API_2);
  const start = performance.now();
  await waitUntil('the seat to look held', async () => {
    const [status] = await seatsOf(sara, ['B-4-7']);
    return { done: status === 'held', saw: status };
  });
  expect(performance.now() - start).toBeLessThan(2_000);
});

test('a query that failed is not kept', async () => {
  const gate = await lockAllSeats();
  try {
    const failing = getMap(sara);
    await waitUntilBlocked(db, { 'api-1': 1 });
    // Only cancels the query. After a killed connection, the next request could fail for another reason: the
    // connection pool can hand out the dead connection once more.
    await db.query(
      `SELECT pg_cancel_backend(pid) FROM pg_stat_activity WHERE application_name = 'api-1' AND wait_event_type = 'Lock'`,
    );
    expect((await failing).status).toBeGreaterThanOrEqual(500);
  } finally {
    await gate.open();
  }
  expect((await getMap(sara)).status).toBe(200);
});

test('an event that does not exist is not kept either', async () => {
  const existing = eventId;
  eventId = uniqueId('later');
  expect((await getMap(sara)).status).toBe(404);
  await db.query(
    `WITH event AS (INSERT INTO events (id, name, starts_at, timezone) SELECT $2, name, starts_at, timezone FROM events WHERE id = $1),
          section AS (INSERT INTO sections (event_id, section) VALUES ($2, 'A'))
     INSERT INTO seats (event_id, id, section, row, number) VALUES ($2, 'A-1-1', 'A', 1, 1)`,
    [existing, eventId],
  );
  expect(await seatsOf(sara, ['A-1-1'])).toEqual(['free']);
});
