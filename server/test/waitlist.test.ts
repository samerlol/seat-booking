import { Queue, QueueEvents } from 'bullmq';
import type { Pool } from 'pg';
import { CHECK_WAITLIST, QUEUE } from '../src/infrastructure/queue/job-names';
import { API_1, API_2, PROXY, send, type Reply } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';
import { cancel, confirm, hold, me, MOVE_EXPIRY, seatStatus, waitUntilEnded } from './support/holds';
import { join, leave, offers, sellOut, waitUntilServed } from './support/waitlist';

let db: Pool;
let eventId: string;
let sara: string;
let ali: string;
let huda: string;
let omar: string;
let lina: string;

beforeAll(() => {
  db = connect();
});
afterAll(() => db.end());
beforeEach(async () => {
  eventId = await newEvent(db);
  [sara, ali, huda, omar, lina] = ['sara', 'ali', 'huda', 'omar', 'lina'].map(uniqueId) as [string, string, string, string, string];
});
afterEach(async () => {
  expect(await findProblems(db, eventId)).toEqual([]);
});

const holdSeats = async (user: string, seatIds: string[]): Promise<string> =>
  (await hold(eventId, user, seatIds)).body.holdId;

describe('POST /events/:eventId/waitlist', () => {
  test('201: joins at the end', async () => {
    const first = await join(eventId, sara, 'B', 2);
    expect(first.status).toBe(201);
    expect(first.body).toEqual({
      entryId: expect.any(String),
      section: 'B',
      count: 2,
      status: 'waiting',
      position: 1,
    });
    expect((await join(eventId, ali, 'B', 1)).body.position).toBe(2);
    expect((await join(eventId, ali, 'C', 1)).body.position).toBe(1);
  });

  test('409 ALREADY_ON_WAITLIST, but only for the same section', async () => {
    await join(eventId, sara, 'B', 2);
    const again = await join(eventId, sara, 'B', 1);
    expect(again.status).toBe(409);
    expect(again.body.error.code).toBe('ALREADY_ON_WAITLIST');
  });

  test.each([
    ['Z', 1],
    ['', 1],
    [undefined, 1],
    ['B', 0],
    ['B', 7],
    ['B', 1.5],
    ['B', '2'],
    ['B', undefined],
  ])('400 INVALID_REQUEST for section %p and count %p', async (section, count) => {
    const reply = await join(eventId, sara, section, count);
    expect(reply.status).toBe(400);
    expect(reply.body.error.code).toBe('INVALID_REQUEST');
  });

  test('404 EVENT_NOT_FOUND', async () => {
    expect((await join('nope', sara, 'B', 1)).body.error.code).toBe('EVENT_NOT_FOUND');
  });
});

describe('DELETE /waitlist/:entryId', () => {
  test('204, also the second time, and everyone behind moves up', async () => {
    const { entryId } = (await join(eventId, sara, 'B', 1)).body;
    await join(eventId, ali, 'B', 1);
    expect((await me(ali)).waitlist[0].position).toBe(2);
    expect((await leave(entryId, sara)).status).toBe(204);
    expect((await leave(entryId, sara)).status).toBe(204);
    expect((await me(sara)).waitlist).toEqual([]);
    expect((await me(ali)).waitlist[0].position).toBe(1);
  });

  test('404 ENTRY_NOT_FOUND for an unknown entry or one that belongs to someone else', async () => {
    const { entryId } = (await join(eventId, sara, 'B', 1)).body;
    for (const [id, user] of [
      [entryId, ali],
      ['00000000-0000-4000-8000-000000000000', sara],
      ['not-an-id', sara],
    ]) {
      const reply = await leave(id, user);
      expect({ status: reply.status, code: reply.body.error.code }).toEqual({ status: 404, code: 'ENTRY_NOT_FOUND' });
    }
    expect((await me(sara)).waitlist).toHaveLength(1);
  });
});

describe('released seats', () => {
  test('go to the first person waiting, as a new 10-minute hold', async () => {
    const holdId = await holdSeats(omar, ['B-4-7']);
    const { entryId } = (await join(eventId, sara, 'B', 1)).body;
    await sellOut(eventId, 'B', ['B-4-7']);
    await cancel(holdId, omar);
    await waitUntilServed(db, eventId);

    const { activeHold, waitlist } = await me(sara);
    expect(activeHold).toMatchObject({ seatIds: ['B-4-7'], fromWaitlist: true });
    expect(waitlist).toEqual([
      {
        entryId,
        section: 'B',
        count: 1,
        status: 'offered',
        position: null,
        offer: { status: 'active', expiresAt: activeHold.expiresAt },
      },
    ]);
    const { rows } = await db.query(
      `SELECT expires_at - created_at = interval '10 minutes' AS exact FROM holds WHERE id = $1`,
      [activeHold.holdId],
    );
    expect(rows[0].exact).toBe(true);
    expect((await leave(entryId, sara)).body.error.code).toBe('ENTRY_NOT_WAITING');
    expect((await confirm(activeHold.holdId, sara)).status).toBe(200);
  });

  test('serve several people, in order, until nobody fits (decision 11)', async () => {
    const holdId = await holdSeats(omar, ['B-4-7', 'B-4-8']);
    await sellOut(eventId, 'B', ['B-4-7', 'B-4-8', 'B-9-1']); // B-9-1 stays free
    await join(eventId, sara, 'B', 2);
    await join(eventId, ali, 'B', 1);
    await join(eventId, huda, 'B', 1);
    await cancel(holdId, omar);
    await waitUntilServed(db, eventId);
    expect(await offers(db, eventId)).toEqual({ [sara]: ['B-4-7', 'B-4-8'], [ali]: ['B-9-1'] });
    expect((await me(huda)).waitlist).toMatchObject([{ status: 'waiting', position: 1, offer: null }]);
  });

  test('pass over someone who needs more seats than there are', async () => {
    const holdId = await holdSeats(omar, ['B-4-7', 'B-4-8']);
    await sellOut(eventId, 'B', ['B-4-7', 'B-4-8']);
    await join(eventId, sara, 'B', 3);
    await join(eventId, ali, 'B', 2);
    await cancel(holdId, omar);
    await waitUntilServed(db, eventId);
    expect(await offers(db, eventId)).toEqual({ [ali]: ['B-4-7', 'B-4-8'] });
    expect((await me(sara)).waitlist).toMatchObject([{ status: 'waiting', position: 1 }]);
  });

  test('pass over someone with an active hold, who keeps their place (decision 2)', async () => {
    const holdId = await holdSeats(omar, ['B-4-7']);
    await holdSeats(sara, ['C-1-1']);
    await join(eventId, sara, 'B', 1);
    await join(eventId, ali, 'B', 1);
    await cancel(holdId, omar);
    await waitUntilServed(db, eventId);
    expect(Object.keys(await offers(db, eventId))).toEqual([ali]);
    expect((await me(sara)).waitlist).toMatchObject([{ status: 'waiting', position: 1 }]);
  });

  test('go back on sale when nobody fits', async () => {
    const holdId = await holdSeats(omar, ['B-4-7']);
    await sellOut(eventId, 'B', ['B-4-7']);
    await join(eventId, sara, 'B', 2);
    await cancel(holdId, omar);
    await waitUntilServed(db, eventId);
    expect(await seatStatus(eventId, 'B-4-7')).toBe('free');
  });

  test('of an expired offer go to the next person, and the page can say that the offer expired (decision 12)', async () => {
    const holdId = await holdSeats(omar, ['B-4-7']);
    await sellOut(eventId, 'B', ['B-4-7']);
    await join(eventId, sara, 'B', 1);
    await join(eventId, ali, 'B', 1);
    await cancel(holdId, omar);
    await waitUntilServed(db, eventId);
    const offer = (await me(sara)).activeHold;
    await db.query(MOVE_EXPIRY, [offer.holdId, 0]);
    await waitUntilEnded(db, offer.holdId);
    await waitUntilServed(db, eventId);

    expect((await me(ali)).activeHold).toMatchObject({ seatIds: ['B-4-7'], fromWaitlist: true });
    const after = await me(sara);
    expect(after.activeHold).toBeNull();
    expect(after.waitlist).toMatchObject([{ status: 'offered', position: null, offer: { status: 'expired' } }]);

    // Sara joins again, at the back. The old entry is no longer shown.
    const again = await join(eventId, sara, 'B', 1);
    expect(again.status).toBe(201);
    expect((await me(sara)).waitlist).toMatchObject([{ entryId: again.body.entryId, status: 'waiting' }]);
  });
});

describe('when the waitlist is checked', () => {
  test('joining while seats are free brings no offer, and neither does a repeated job (decision 3)', async () => {
    await join(eventId, sara, 'B', 1);
    const connection = { url: process.env.REDIS_URL };
    const queue = new Queue(QUEUE, { connection });
    const events = new QueueEvents(QUEUE, { connection });
    try {
      await events.waitUntilReady();
      const job = await queue.add(CHECK_WAITLIST, { eventId, section: 'B' });
      await job.waitUntilFinished(events, 10_000);
    } finally {
      await Promise.all([queue.close(), events.close()]);
    }
    expect((await me(sara)).waitlist).toMatchObject([{ status: 'waiting', position: 1 }]);
  });

  test('a release whose job was lost is found by the sweep', async () => {
    await join(eventId, sara, 'B', 1);
    // What the database looks like after a crash between the commit and the job.
    await db.query(
      `WITH seat AS (UPDATE seats SET status = 'releasing' WHERE event_id = $1 AND id = 'B-4-7')
       UPDATE sections SET needs_check = true WHERE event_id = $1 AND section = 'B'`,
      [eventId],
    );
    await waitUntilServed(db, eventId);
    expect(Object.keys(await offers(db, eventId))).toEqual([sara]);
  });

  test('until then nobody else can take the seat, and an overdue hold does not cost a place in the queue', async () => {
    const holdId = await holdSeats(omar, ['B-4-7']);
    const overdue = await holdSeats(sara, ['E-1-1']);
    await sellOut(eventId, 'B', ['B-4-7']);
    await join(eventId, sara, 'B', 1);
    await join(eventId, ali, 'B', 1);

    // The gate stops the workers from expiring Sara's hold. They must do that before they serve section B.
    const gate = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = 'E-1-1' FOR UPDATE`, [eventId]);
    try {
      await db.query(MOVE_EXPIRY, [overdue, 0]);
      await waitUntilBlocked(db, { worker: 1 });
      await cancel(holdId, omar);
      expect(await seatStatus(eventId, 'B-4-7')).toBe('held');
      const jump = await hold(eventId, lina, ['B-4-7']);
      expect(jump.body.error).toMatchObject({ code: 'SEAT_UNAVAILABLE', unavailable: ['B-4-7'] });
    } finally {
      await gate.open();
    }
    await waitUntilServed(db, eventId);
    expect(await offers(db, eventId)).toEqual({ [sara]: ['B-4-7'] });
  });
});

describe('races with the waitlist', () => {
  test('someone who joins just before a release gets the offer', async () => {
    const holdId = await holdSeats(omar, ['B-4-7']);
    const gate = await closeGate(db, `SELECT 1 FROM sections WHERE event_id = $1 AND section = 'B' FOR UPDATE`, [eventId]);
    try {
      const joining = join(eventId, sara, 'B', 1, API_1);
      await waitUntilBlocked(db, { 'api-1': 1 });
      const cancelling = cancel(holdId, omar, API_2);
      await waitUntilBlocked(db, { 'api-1': 1, 'api-2': 1 });
      await gate.open();
      expect((await joining).status).toBe(201);
      expect((await cancelling).status).toBe(204);
    } finally {
      await gate.open();
    }
    await waitUntilServed(db, eventId);
    expect(Object.keys(await offers(db, eventId))).toEqual([sara]);
  });

  test.each(['leaving', 'offer'])('leaving and getting an offer at the same moment, the %s comes first', async (first) => {
    const holdId = await holdSeats(omar, ['B-4-7']);
    await sellOut(eventId, 'B', ['B-4-7']);
    const { entryId } = (await join(eventId, sara, 'B', 1)).body;
    await join(eventId, ali, 'B', 1);
    const gate = await closeGate(db, `SELECT 1 FROM waitlist_entries WHERE id = $1 FOR UPDATE`, [entryId]);
    let leaving: Promise<Reply> | undefined;
    try {
      if (first === 'leaving') {
        leaving = leave(entryId, sara);
        await waitUntilBlocked(db, { api: 1 });
      }
      await cancel(holdId, omar);
      await waitUntilBlocked(db, { worker: 1 });
      if (first === 'offer') {
        leaving = leave(entryId, sara);
        await waitUntilBlocked(db, { api: 1, worker: 1 });
      }
    } finally {
      await gate.open();
    }
    const reply = await leaving!;
    await waitUntilServed(db, eventId);
    if (first === 'leaving') {
      expect(reply.status).toBe(204);
      expect(await offers(db, eventId)).toEqual({ [ali]: ['B-4-7'] });
    } else {
      expect(reply.body.error.code).toBe('ENTRY_NOT_WAITING');
      expect(await offers(db, eventId)).toEqual({ [sara]: ['B-4-7'] });
    }
  });

  test('a release that arrives while a worker decides that nobody fits is not lost', async () => {
    const first = await holdSeats(omar, ['B-4-7']);
    const second = await holdSeats(lina, ['B-4-8']);
    await sellOut(eventId, 'B', ['B-4-7', 'B-4-8']);
    const { entryId } = (await join(eventId, sara, 'B', 1)).body;
    await join(eventId, ali, 'B', 2);

    // Sara is leaving, but that is not committed yet. The worker has to wait to see whether she still wants a seat.
    const gate = await closeGate(db, `UPDATE waitlist_entries SET status = 'cancelled' WHERE id = $1`, [entryId]);
    let cancelling;
    try {
      await cancel(first, omar);
      await waitUntilBlocked(db, { worker: 1 });
      // The worker only knows about B-4-7, which is not enough for Ali. Now B-4-8 is released too.
      // That must wait for the worker. If it does not, we go on anyway and Ali gets no offer below.
      cancelling = cancel(second, lina);
      await Promise.race([cancelling, waitUntilBlocked(db, { worker: 1, api: 1 })]);
    } finally {
      await gate.open();
    }
    expect((await cancelling).status).toBe(204);
    await waitUntilServed(db, eventId);
    expect(await offers(db, eventId)).toEqual({ [ali]: ['B-4-7', 'B-4-8'] });
  });

  test('20 people who join at the same moment get the places 1 to 20', async () => {
    const people = Array.from({ length: 20 }, () => uniqueId('fan'));
    const replies = await Promise.all(people.map((user, i) => join(eventId, user, 'B', 1, i % 2 === 0 ? API_1 : API_2)));
    const places = replies.map((reply) => reply.body.position);
    expect([...places].sort((a, b) => a - b)).toEqual(people.map((_, i) => i + 1));
    // The place they were told is the place they really have.
    const now = await Promise.all(people.map(async (user) => (await me(user)).waitlist[0].position));
    expect(now).toEqual(places);
  });

  test('a cancel does not deadlock with a worker that is still locking the free seats', async () => {
    const holdId = await holdSeats(omar, ['B-4-7']);
    await join(eventId, sara, 'B', 1);
    // Workers lock the free seats in id order, so this stops them at the very first one.
    const gate = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = 'B-1-1' FOR UPDATE`, [eventId]);
    let cancelling;
    try {
      await cancel(holdId, omar);
      await waitUntilBlocked(db, { worker: 1 });
      // The worker saw B-9-9 as free and still has to lock it. Meanwhile Lina takes it and cancels.
      const second = await holdSeats(lina, ['B-9-9']);
      cancelling = cancel(second, lina);
      await waitUntilBlocked(db, { worker: 1, api: 1 });
    } finally {
      await gate.open();
    }
    expect((await cancelling).status).toBe(204);
    await waitUntilServed(db, eventId);
    expect(await offers(db, eventId)).toEqual({ [sara]: ['B-1-1'] });
    expect(await seatStatus(eventId, 'B-9-9')).toBe('free');
  });

  test('releases in all sections at once, with the same people waiting everywhere', async () => {
    const sections = ['A', 'B', 'C', 'D', 'E'];
    const holds = await Promise.all(
      sections.flatMap((section) =>
        [1, 2, 3, 4].map(async (row) => {
          const user = uniqueId(`owner-${section}-${row}`);
          return { user, holdId: await holdSeats(user, [1, 2, 3].map((n) => `${section}-${row}-${n}`)) };
        }),
      ),
    );
    // Every section has the same 12 people in a different order.
    const waiter = uniqueId('waiter');
    for (const [i, section] of sections.entries()) {
      for (let n = 0; n < 12; n++) await join(eventId, `${waiter}-${(n * 5 + i) % 12}`, section, 1 + (n % 3));
    }
    await Promise.all(holds.map(({ user, holdId }, i) => cancel(holdId, user, i % 2 === 0 ? API_1 : API_2)));
    await waitUntilServed(db, eventId);
    expect(Object.keys(await offers(db, eventId))).toHaveLength(12); // everyone gets one offer, nobody two
    const { body } = await send('GET', `${PROXY}/events/${eventId}/seats`, { user: 'x' });
    const held = body.filter((seat: any) => seat.status === 'held').length;
    const { rows } = await db.query(`SELECT sum(count)::int AS offered FROM waitlist_entries WHERE event_id = $1 AND status = 'offered'`, [eventId]);
    expect(held).toBe(rows[0].offered);
  });
});
