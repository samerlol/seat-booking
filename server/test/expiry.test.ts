import { Queue, QueueEvents } from 'bullmq';
import type { Pool } from 'pg';
import { EXPIRE_HOLD, QUEUE } from '../src/infrastructure/queue/job-names';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { cancel, confirm, hold, holdStatus, me, MOVE_EXPIRY, seatStatus, waitUntilEnded } from './support/holds';

describe('expiry', () => {
  const connection = { url: process.env.REDIS_URL };
  let db: Pool;
  let queue: Queue;
  let eventId: string;
  let sara: string;
  let omar: string;
  let holdId: string;

  beforeAll(() => {
    db = connect();
    queue = new Queue(QUEUE, { connection });
  });
  afterAll(() => Promise.all([db.end(), queue.close()]));
  beforeEach(async () => {
    eventId = await newEvent(db);
    [sara, omar] = [uniqueId('sara'), uniqueId('omar')];
    holdId = (await hold(eventId, sara, ['B-4-7', 'B-4-8'])).body.holdId;
  });
  afterEach(async () => {
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  test('a new hold gets a job that runs in 10 minutes', async () => {
    const job = (await queue.getDelayed()).find((delayed) => delayed.data.holdId === holdId);
    expect(job).toMatchObject({ name: EXPIRE_HOLD, delay: 600_000 });
  });

  /** Runs the hold's expiry job now, on a real worker, and waits until it is finished. */
  async function runExpiryJob(): Promise<void> {
    const events = new QueueEvents(QUEUE, { connection });
    try {
      await events.waitUntilReady();
      const job = await queue.add(EXPIRE_HOLD, { holdId });
      await job.waitUntilFinished(events, 10_000);
    } finally {
      await events.close();
    }
  }

  test('a job that runs too early changes nothing', async () => {
    await runExpiryJob();
    expect(await holdStatus(db, holdId)).toBe('active');
  });

  // Confirming or cancelling leaves the job in the queue, so these two happen every day.
  test('the job of a confirmed hold does not touch the booking', async () => {
    await confirm(holdId, sara);
    await db.query(MOVE_EXPIRY, [holdId, 0]);
    await runExpiryJob();
    expect(await holdStatus(db, holdId)).toBe('confirmed');
    expect(await seatStatus(eventId, 'B-4-7')).toBe('booked');
  });

  test('the job of a cancelled hold does not free the seat for a second time', async () => {
    await cancel(holdId, sara);
    await hold(eventId, omar, ['B-4-7']);
    await db.query(MOVE_EXPIRY, [holdId, 0]);
    await runExpiryJob();
    expect(await holdStatus(db, holdId)).toBe('cancelled');
    expect(await seatStatus(eventId, 'B-4-7', omar)).toBe('mine');
  });

  test('the workers expire a hold whose job was lost, and its seats are free again', async () => {
    // The job is still 10 minutes away, so only the sweep can find this hold.
    await db.query(MOVE_EXPIRY, [holdId, 0]);
    await waitUntilEnded(db, holdId);
    expect(await holdStatus(db, holdId)).toBe('expired');
    expect(await seatStatus(eventId, 'B-4-7')).toBe('free');
  });

  test('between the expiry time and the release, the hold is over but its seats still look held', async () => {
    // The gate keeps the workers from releasing the seats.
    const gate = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = 'B-4-7' FOR UPDATE`, [eventId]);
    try {
      await db.query(MOVE_EXPIRY, [holdId, 0]);
      await waitUntilBlocked(db, { worker: 1 });
      expect(await holdStatus(db, holdId)).toBe('active');
      expect((await me(sara)).activeHold).toBeNull();
      expect(await seatStatus(eventId, 'B-4-7', sara)).toBe('held');
      expect(await seatStatus(eventId, 'B-4-7', omar)).toBe('held');

      // Sara wants a new hold, with one of her old seats. The API and a worker now both try to expire
      // her old hold. B-4-7 is not in the new hold, so the API can only be waiting because of the old one.
      const again = hold(eventId, sara, ['B-4-8', 'C-1-1']);
      await waitUntilBlocked(db, { worker: 1, api: 1 });
      await gate.open();
      expect((await again).status).toBe(201);
    } finally {
      await gate.open();
    }
    expect(await holdStatus(db, holdId)).toBe('expired');
  });
});
