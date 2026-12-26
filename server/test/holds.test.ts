import type { Pool } from 'pg';
import { API_1, API_2, PROXY, send, type Reply } from './support/api';
import { findProblems } from './support/consistency';
import { connect, newEvent, uniqueId } from './support/db';
import { closeGate, waitUntilBlocked } from './support/gate';

describe('POST /events/:eventId/holds', () => {
  let db: Pool;
  let eventId: string;
  let sara: string;
  let omar: string;

  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());
  beforeEach(async () => {
    eventId = await newEvent(db);
    [sara, omar] = [uniqueId('sara'), uniqueId('omar')];
  });

  const hold = (user: string, seatIds: unknown, api = PROXY) =>
    send('POST', `${api}/events/${eventId}/holds`, { user, body: { seatIds } });

  async function seatStatus(seatId: string, headers: Record<string, string>): Promise<string> {
    const reply = await send('GET', `${PROXY}/events/${eventId}/seats`, { headers });
    return reply.body.find((seat: any) => seat.seatId === seatId).status;
  }

  /** Sends the requests to both APIs in turn, and lets none finish before all of them wait for a seat. */
  async function race(seatsToLock: string[], requests: ((api: string) => Promise<Reply>)[]): Promise<Reply[]> {
    const gate = await closeGate(db, `SELECT 1 FROM seats WHERE event_id = $1 AND id = ANY($2) FOR UPDATE`, [
      eventId,
      seatsToLock,
    ]);
    try {
      const replies = requests.map((request, i) => request(i % 2 === 0 ? API_1 : API_2));
      const half = Math.floor(requests.length / 2);
      await waitUntilBlocked(db, { 'api-1': requests.length - half, 'api-2': half });
      await gate.open();
      return await Promise.all(replies);
    } finally {
      await gate.open();
    }
  }

  const outcomes = (replies: Reply[]) => replies.map((r) => (r.status === 201 ? '201' : r.body.error.code)).sort();

  test('201: holds the seats', async () => {
    const reply = await hold(sara, ['B-4-8', 'B-4-7']);
    expect(reply.status).toBe(201);
    expect(reply.body).toEqual({
      holdId: expect.stringMatching(/^[0-9a-f-]{36}$/),
      seatIds: ['B-4-8', 'B-4-7'],
      status: 'active',
      expiresAt: expect.stringMatching(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/),
    });
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  test('201: accepts 6 seats, the most allowed', async () => {
    const reply = await hold(sara, ['A-1-1', 'A-1-2', 'A-1-3', 'A-1-4', 'A-1-5', 'A-1-6']);
    expect(reply.status).toBe(201);
    expect(reply.body.seatIds).toHaveLength(6);
  });

  test('R4: the hold expires exactly 10 minutes after it is created, by the database clock', async () => {
    const { rows: before } = await db.query('SELECT clock_timestamp() AS now');
    const { body } = await hold(sara, ['B-4-7']);
    const { rows } = await db.query(
      `SELECT expires_at - created_at = interval '10 minutes' AS exact, expires_at,
              created_at BETWEEN $2 AND clock_timestamp() AS database_clock
       FROM holds WHERE id = $1`,
      [body.holdId, before[0].now],
    );
    expect(rows[0]).toEqual({ exact: true, database_clock: true, expires_at: new Date(body.expiresAt) });
  });

  test('the seat map shows the seat as mine to its owner and as held to everyone else', async () => {
    const samer = uniqueId('سامر');
    await hold(samer, ['B-4-7']);
    expect(await seatStatus('B-4-7', { 'X-User-Id': encodeURIComponent(samer) })).toBe('mine');
    // The same name typed into curl, which sends plain UTF-8.
    const asSentByCurl = Buffer.from(samer, 'utf8').toString('latin1');
    expect(await seatStatus('B-4-7', { 'X-User-Id': asSentByCurl })).toBe('mine');
    expect(await seatStatus('B-4-7', { 'X-User-Id': omar })).toBe('held');
  });

  test('R3: if any seat is taken, nothing is held and the taken seats are listed', async () => {
    await hold(omar, ['B-4-7', 'B-4-8']);
    const reply = await hold(sara, ['B-4-9', 'B-4-8', 'B-4-7']);
    expect(reply.status).toBe(409);
    expect(reply.body).toEqual({
      error: {
        code: 'SEAT_UNAVAILABLE',
        message: 'Seats B-4-7 and B-4-8 are not free',
        unavailable: ['B-4-7', 'B-4-8'],
      },
    });
    expect(await seatStatus('B-4-9', { 'X-User-Id': sara })).toBe('free');
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  test('R2: a second hold by the same user is refused', async () => {
    await hold(sara, ['B-4-7']);
    const reply = await hold(sara, ['C-1-1']);
    expect(reply.status).toBe(409);
    expect(reply.body.error.code).toBe('ACTIVE_HOLD_EXISTS');
  });

  test('R2: one user holds 10 different seats at the same moment, and only one succeeds', async () => {
    const seats = Array.from({ length: 10 }, (_, i) => `A-1-${i + 1}`);
    const replies = await race(
      seats,
      seats.map((seat) => (api) => hold(sara, [seat], api)),
    );
    expect(outcomes(replies)).toEqual(['201', ...Array(9).fill('ACTIVE_HOLD_EXISTS')]);
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  test("R2: one user sends the same hold twice, and the user's own hold is not reported as someone else's", async () => {
    const same = (api: string) => hold(sara, ['B-4-7'], api);
    const replies = await race(['B-4-7'], [same, same]);
    expect(outcomes(replies)).toEqual(['201', 'ACTIVE_HOLD_EXISTS']);
  });

  test('R3: 60 users want overlapping seats, and nobody gets part of a request or a server error', async () => {
    const requests = Array.from({ length: 60 }, (_, i) => {
      const seats = [0, 3, 6].map((step) => `A-1-${((i + step) % 10) + 1}`);
      return hold(uniqueId('user'), i % 3 === 0 ? seats.reverse() : seats, i % 2 === 0 ? API_1 : API_2);
    });
    const replies = await Promise.all(requests);
    expect(new Set(outcomes(replies))).toEqual(new Set(['201', 'SEAT_UNAVAILABLE']));
    expect(await findProblems(db, eventId)).toEqual([]);
  });

  test.each([
    ['no seats', []],
    ['more than 6 seats', ['A-1-1', 'A-1-2', 'A-1-3', 'A-1-4', 'A-1-5', 'A-1-6', 'A-1-7']],
    ['a seat that does not exist', ['A-1-1', 'Z-9-9']],
    ['the same seat twice', ['A-1-1', 'A-1-1']],
    ['something that is not a list', 'A-1-1'],
    ['something that is not a seat id', [7]],
    ['nothing at all', undefined],
    ['a character that Postgres cannot store', ['A-1-1\u0000']],
  ])('400 INVALID_REQUEST for %s', async (_, seatIds) => {
    const reply = await hold(sara, seatIds);
    expect(reply.status).toBe(400);
    expect(reply.body).toEqual({ error: { code: 'INVALID_REQUEST', message: expect.any(String) } });
    expect(await seatStatus('A-1-1', { 'X-User-Id': sara })).toBe('free');
  });

  test('400 INVALID_REQUEST for a body that is not JSON', async () => {
    const response = await fetch(`${PROXY}/events/${eventId}/holds`, {
      method: 'POST',
      headers: { 'X-User-Id': sara, 'Content-Type': 'application/json' },
      body: '{"seatIds": [',
    });
    expect(response.status).toBe(400);
    expect((await response.json()).error.code).toBe('INVALID_REQUEST');
  });

  test('404 EVENT_NOT_FOUND for an unknown event', async () => {
    const reply = await send('POST', `${PROXY}/events/nope/holds`, { user: sara, body: { seatIds: ['A-1-1'] } });
    expect(reply.status).toBe(404);
    expect(reply.body.error.code).toBe('EVENT_NOT_FOUND');
  });
});
