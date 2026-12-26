import { Queue } from 'bullmq';
import type { Pool } from 'pg';
import { EXPIRE_HOLD, QUEUE } from '../src/infrastructure/queue/job-names';
import { API_1, API_2 } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { waitUntilBlocked } from './support/gate';
import { confirm, hold, MOVE_EXPIRY, waitUntilEnded } from './support/holds';

const RUNS = 50;

/** When to let both sides go, in milliseconds before (-) or after (+) the expiry time. */
function openingTime(run: number): number {
  if (run < 10) return -1_000; // well before: the confirm can still win
  if (run < 40) return (run % 7) - 5; // -5 to +1: they really meet at the expiry time
  return 20; // after: the confirm must lose
}

describe('T2: a confirm and an expiry at the same moment', () => {
  let db: Pool;
  let queue: Queue;
  beforeAll(() => {
    db = connect();
    queue = new Queue(QUEUE, { connection: { url: process.env.REDIS_URL } });
  });
  afterAll(() => Promise.all([db.end(), queue.close()]));

  test(`${RUNS} runs: always one winner, never both and never neither`, async () => {
    const eventId = await newEvent(db);
    const wins = { confirm: 0, expiry: 0 };

    for (let run = 0; run < RUNS; run++) {
      const user = uniqueId('user');
      const seatId = `A-${Math.floor(run / 10) + 1}-${(run % 10) + 1}`;
      const { holdId } = (await hold(eventId, user, [seatId])).body;
      const opening = openingTime(run);

      // The gate locks the hold and moves its expiry time close to now.
      const gate = await db.connect();
      let reply;
      try {
        await gate.query('BEGIN');
        await gate.query(MOVE_EXPIRY, [holdId, opening === -1_000 ? 1_000 : 100]);

        const sides = [
          () => confirm(holdId, user, run % 4 < 2 ? API_1 : API_2),
          () => queue.add(EXPIRE_HOLD, { holdId }, { removeOnComplete: true }),
        ];
        if (run % 2 === 1) sides.reverse();
        const started = sides.map((start) => start());
        await waitUntilBlocked(db, { api: 1, worker: 1 });

        // Both sides wait for the hold now. Let go at the chosen moment, by the database clock.
        await gate.query(
          `SELECT pg_sleep_until(expires_at + $2 * interval '1 millisecond') FROM holds WHERE id = $1`,
          [holdId, opening],
        );
        await gate.query('COMMIT');
        reply = (await Promise.all(started)).find((result: any) => 'status' in result && 'body' in result) as any;
      } finally {
        await gate.query('ROLLBACK');
        gate.release();
      }

      await waitUntilEnded(db, holdId);
      const { rows } = await db.query(
        `SELECT h.status AS hold, s.status AS seat, (SELECT count(*)::int FROM bookings WHERE hold_id = h.id) AS bookings
         FROM holds h JOIN seats s ON s.event_id = h.event_id AND s.id = $2 WHERE h.id = $1`,
        [holdId, seatId],
      );
      const result = { run, answer: reply.body.error?.code ?? reply.status, ...rows[0] };
      if (reply.status === 200) {
        wins.confirm++;
        expect(result).toEqual({ run, answer: 200, hold: 'confirmed', seat: 'booked', bookings: 1 });
        expect(opening).toBeLessThan(20); // a confirm after the expiry time breaks R5
      } else {
        wins.expiry++;
        expect(result).toEqual({ run, answer: 'HOLD_EXPIRED', hold: 'expired', seat: 'free', bookings: 0 });
      }
    }

    process.stdout.write(`T2: the confirm won ${wins.confirm} runs, the expiry won ${wins.expiry}\n`);
    expect(wins.confirm).toBeGreaterThan(0);
    expect(wins.expiry).toBeGreaterThan(0);
    expect(await findProblems(db, eventId)).toEqual([]);
  }, 60_000);
});
