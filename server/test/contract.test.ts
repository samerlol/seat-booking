import type { Pool } from 'pg';
import { API_1, PROXY, send, type Reply } from './support/api';
import { connect, newEvent, uniqueId } from './support/db';
import { cancel, confirm, hold, MOVE_EXPIRY, waitUntilEnded } from './support/holds';
import { openOwnApi } from './support/own-api';
import { join, leave, waitUntilServed } from './support/waitlist';

// The exact text of every answer: names and order of the fields, codes and messages. Clients depend on it, and a
// saved answer has to be the same in every byte (R9). The other tests check when each answer is given.

const JSON_TYPE = 'application/json; charset=utf-8';
const UNKNOWN_ID = '00000000-0000-4000-8000-000000000000';

/** Status, content type and body, with ids and times replaced, because they are new on every run. */
const exact = ({ status, headers, text }: Reply) => ({
  status,
  type: headers.get('Content-Type'),
  text: text
    .replace(/[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}/g, 'ID')
    .replace(/\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z/g, 'TIME'),
});
const json = (status: number, text: string) => ({ status, type: JSON_TYPE, text });
const refusal = (status: number, code: string, message: string) =>
  json(status, `{"error":{"code":"${code}","message":"${message}"}}`);
const EMPTY = { status: 204, type: null, text: '' };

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

const get = (path: string, user = sara) => send('GET', PROXY + path, { user });

describe('events', () => {
  test('GET /events/:eventId', async () => {
    const reply = await get('/events/summer-concert');
    expect(reply.text).toBe(
      '{"id":"summer-concert","name":"Summer Concert","startsAt":"2027-06-20T17:00:00.000Z",' +
        '"timezone":"Asia/Amman","sections":["A","B","C","D","E"]}',
    );
    expect(exact(reply)).toMatchObject({ status: 200, type: JSON_TYPE });
  });

  test('GET /events/:eventId/seats, with a seat in every status', async () => {
    await confirm((await hold(eventId, sara, ['A-1-2'])).body.holdId, sara);
    await hold(eventId, sara, ['A-1-3']);
    await hold(eventId, omar, ['A-1-4']);
    const special: Record<string, string> = { 'A-1-2': 'booked', 'A-1-3': 'mine', 'A-1-4': 'held' };
    const seats = ['A', 'B', 'C', 'D', 'E'].flatMap((section) =>
      Array.from({ length: 100 }, (_, i) => {
        const [row, number] = [Math.floor(i / 10) + 1, (i % 10) + 1];
        const seatId = `${section}-${row}-${number}`;
        return `{"seatId":"${seatId}","section":"${section}","row":${row},"number":${number},"status":"${special[seatId] ?? 'free'}"}`;
      }),
    );
    expect(exact(await get(`/events/${eventId}/seats`))).toEqual(json(200, `[${seats.join(',')}]`));
  });

  test('404 for an event that does not exist', async () => {
    const expected = refusal(404, 'EVENT_NOT_FOUND', 'This event does not exist');
    expect(exact(await get('/events/nope'))).toEqual(expected);
    expect(exact(await get('/events/nope/seats'))).toEqual(expected);
    expect(exact(await hold('nope', sara, ['A-1-1']))).toEqual(expected);
    expect(exact(await join('nope', sara, 'A', 1))).toEqual(expected);
  });
});

describe('POST /events/:eventId/holds', () => {
  test('201', async () => {
    expect(exact(await hold(eventId, sara, ['B-4-8', 'B-4-7']))).toEqual(
      json(201, '{"holdId":"ID","seatIds":["B-4-8","B-4-7"],"status":"active","expiresAt":"TIME"}'),
    );
  });

  test.each([
    [[], 'Choose at least one seat'],
    [['A-1-1', 'A-1-2', 'A-1-3', 'A-1-4', 'A-1-5', 'A-1-6', 'A-1-7'], 'Choose at most 6 seats'],
    [['A-1-1', 'seat 7'], 'A seat id looks like B-4-7'],
    [['A-1-1', 'A-1-1'], 'Choose each seat only once'],
    [['Z-9-9', 'A-1-1', 'A-99-1'], 'Unknown seats: Z-9-9, A-99-1'],
  ])('400 for %j', async (seatIds, message) => {
    expect(exact(await hold(eventId, sara, seatIds))).toEqual(refusal(400, 'INVALID_REQUEST', message));
  });

  test('409 with the seats that are not free', async () => {
    await hold(eventId, omar, ['C-1-1', 'C-1-10', 'C-1-2']);
    const taken = (message: string, unavailable: string[]) =>
      json(409, `{"error":{"code":"SEAT_UNAVAILABLE","message":"${message}","unavailable":${JSON.stringify(unavailable)}}}`);
    expect(exact(await hold(eventId, sara, ['C-1-1', 'D-1-1']))).toEqual(taken('Seat C-1-1 is not free', ['C-1-1']));
    expect(exact(await hold(eventId, sara, ['C-1-2', 'C-1-1']))).toEqual(
      taken('Seats C-1-1 and C-1-2 are not free', ['C-1-1', 'C-1-2']),
    );
    expect(exact(await hold(eventId, sara, ['C-1-2', 'C-1-10', 'C-1-1']))).toEqual(
      taken('Seats C-1-1, C-1-10 and C-1-2 are not free', ['C-1-1', 'C-1-10', 'C-1-2']),
    );
  });

  test('409 for a second hold', async () => {
    await hold(eventId, sara, ['A-1-1']);
    expect(exact(await hold(eventId, sara, ['A-1-2']))).toEqual(
      refusal(409, 'ACTIVE_HOLD_EXISTS', 'You already have an active hold. Confirm or cancel it first'),
    );
  });

  test('429, with the same number of seconds in the header and in the message', async () => {
    for (let i = 0; i < 10; i++) await hold(eventId, sara, []);
    const reply = await hold(eventId, sara, ['A-1-1']);
    const seconds = reply.headers.get('Retry-After');
    expect(seconds).toMatch(/^\d+$/);
    expect(exact(reply)).toEqual(
      refusal(429, 'RATE_LIMITED', `Too many hold requests. Try again in ${seconds} ${seconds === '1' ? 'second' : 'seconds'}`),
    );
  });

  test('422 for a key that was used for another request, and 400 for a key that is too long', async () => {
    const key = uniqueId('key');
    await hold(eventId, sara, ['A-1-1'], PROXY, key);
    expect(exact(await hold(eventId, sara, ['A-1-2'], PROXY, key))).toEqual(
      refusal(422, 'IDEMPOTENCY_KEY_REUSED', 'This Idempotency-Key was used for another request'),
    );
    expect(exact(await hold(eventId, sara, ['A-1-2'], PROXY, 'k'.repeat(256)))).toEqual(
      refusal(400, 'INVALID_REQUEST', 'An Idempotency-Key has 1 to 255 characters'),
    );
  });
});

describe('confirming and cancelling', () => {
  const holdSeats = async (seatIds: string[]): Promise<string> => (await hold(eventId, sara, seatIds)).body.holdId;

  test('200 and 204', async () => {
    expect(exact(await confirm(await holdSeats(['B-4-10', 'B-4-9']), sara))).toEqual(
      json(200, '{"bookingId":"ID","seatIds":["B-4-9","B-4-10"]}'),
    );
    expect(exact(await cancel(await holdSeats(['B-4-8']), sara))).toEqual(EMPTY);
  });

  test.each([
    ['confirm', confirm],
    ['cancel', cancel],
  ])('%s: 404 and 409 HOLD_NOT_ACTIVE', async (_, action) => {
    expect(exact(await action(UNKNOWN_ID, sara))).toEqual(refusal(404, 'HOLD_NOT_FOUND', 'This hold does not exist'));
    const holdId = await holdSeats(['B-4-7']);
    await cancel(holdId, sara);
    expect(exact(await action(holdId, sara))).toEqual(refusal(409, 'HOLD_NOT_ACTIVE', 'This hold has already ended'));
  });

  test('409 HOLD_EXPIRED', async () => {
    const holdId = await holdSeats(['B-4-7']);
    await db.query(MOVE_EXPIRY, [holdId, 0]);
    await waitUntilEnded(db, holdId);
    expect(exact(await confirm(holdId, sara))).toEqual(
      refusal(409, 'HOLD_EXPIRED', 'This hold has expired and its seats were released'),
    );
  });
});

describe('the waitlist', () => {
  test('201 and 204', async () => {
    const reply = await join(eventId, sara, 'B', 2);
    expect(exact(reply)).toEqual(json(201, '{"entryId":"ID","section":"B","count":2,"status":"waiting","position":1}'));
    expect(exact(await leave(reply.body.entryId, sara))).toEqual(EMPTY);
  });

  test('400, 404 and 409', async () => {
    const invalid = (message: string) => refusal(400, 'INVALID_REQUEST', message);
    expect(exact(await join(eventId, sara, 'Z', 1))).toEqual(invalid('There is no section Z'));
    expect(exact(await join(eventId, sara, 'B', 7))).toEqual(invalid('Ask for 1 to 6 seats'));
    // A quote inside a JSON text is written as \"
    expect(exact(await join(eventId, sara, 'b', 1))).toEqual(invalid('Choose a section, for example \\"B\\"'));
    expect(exact(await leave(UNKNOWN_ID, sara))).toEqual(
      refusal(404, 'ENTRY_NOT_FOUND', 'This waitlist entry does not exist'),
    );
    await join(eventId, sara, 'B', 1);
    expect(exact(await join(eventId, sara, 'B', 1))).toEqual(
      refusal(409, 'ALREADY_ON_WAITLIST', 'You are already on the waitlist for section B'),
    );
  });
});

describe('GET /me', () => {
  test('for a new user', async () => {
    expect(exact(await get('/me'))).toEqual(json(200, '{"activeHold":null,"bookings":[],"waitlist":[],"serverTime":"TIME"}'));
  });

  test('with a booking, an offer and a place on a waitlist, and after the offer expired', async () => {
    await confirm((await hold(eventId, sara, ['A-1-1'])).body.holdId, sara);
    const taken = (await hold(eventId, omar, ['B-1-1'])).body.holdId;
    const { entryId } = (await join(eventId, sara, 'B', 1)).body;
    await join(eventId, sara, 'C', 2);
    await cancel(taken, omar);
    await waitUntilServed(db, eventId);

    const offeredHold = '{"holdId":"ID","seatIds":["B-1-1"],"expiresAt":"TIME","fromWaitlist":true}';
    const meWith = (activeHold: string, offer: string) =>
      `{"activeHold":${activeHold},"bookings":[{"bookingId":"ID","seatIds":["A-1-1"]}],"waitlist":[` +
      `{"entryId":"ID","section":"B","count":1,"status":"offered","position":null,"offer":{"status":"${offer}","expiresAt":"TIME"}},` +
      `{"entryId":"ID","section":"C","count":2,"status":"waiting","position":1,"offer":null}],"serverTime":"TIME"}`;
    const reply = await get('/me');
    expect(exact(reply)).toEqual(json(200, meWith(offeredHold, 'active')));
    expect(exact(await leave(entryId, sara))).toEqual(
      refusal(409, 'ENTRY_NOT_WAITING', 'You already got an offer for this entry'),
    );

    await db.query(MOVE_EXPIRY, [reply.body.activeHold.holdId, 0]);
    await waitUntilEnded(db, reply.body.activeHold.holdId);
    expect(exact(await get('/me'))).toEqual(json(200, meWith('null', 'expired')));
  });
});

describe('everything else', () => {
  test('GET /health', async () => {
    expect(exact(await send('GET', `${API_1}/health`))).toEqual(json(200, '{"database":"up","redis":"up","instance":"api-1"}'));
  });

  test.each([
    [{}, 'The X-User-Id header is required'],
    [{ 'X-User-Id': 'x'.repeat(51) }, 'X-User-Id can have at most 50 characters'],
    [{ 'X-User-Id': 'sara%07' }, 'X-User-Id contains a character that is not allowed'],
  ])('400 for the headers %j', async (headers, message) => {
    expect(exact(await send('GET', `${PROXY}/me`, { headers }))).toEqual(refusal(400, 'INVALID_REQUEST', message));
  });

  test('an unknown address, and a body that is too large', async () => {
    expect(exact(await get('/nothing-here'))).toEqual(refusal(404, 'NOT_FOUND', 'This address does not exist'));
    expect(exact(await hold(eventId, sara, ['x'.repeat(200_000)]))).toEqual(
      refusal(413, 'INVALID_REQUEST', 'request entity too large'),
    );
  });

  test('500 when the database is gone', async () => {
    const own = await openOwnApi();
    try {
      await own.start();
      await own.postgres.cut();
      expect(exact(await send('GET', `${own.url}/me`, { user: sara }))).toEqual(
        refusal(500, 'INTERNAL_ERROR', 'Something went wrong. Please try again'),
      );
    } finally {
      await own.close();
    }
  });
});
