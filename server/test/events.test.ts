import type { Pool } from 'pg';
import { PROXY, send } from './support/api';
import { connect, newEvent } from './support/db';

describe('GET /events/:eventId', () => {
  test('returns the seeded event', async () => {
    const reply = await send('GET', `${PROXY}/events/summer-concert`, { user: 'sara' });
    expect(reply.status).toBe(200);
    expect(reply.body).toEqual({
      id: 'summer-concert',
      name: 'Summer Concert',
      startsAt: '2027-06-20T17:00:00.000Z',
      timezone: 'Asia/Amman',
      sections: ['A', 'B', 'C', 'D', 'E'],
    });
  });

  test.each(['/events/no-such-event', '/events/no-such-event/seats'])('%s: 404 EVENT_NOT_FOUND', async (path) => {
    const reply = await send('GET', PROXY + path, { user: 'sara' });
    expect(reply.status).toBe(404);
    expect(reply.body).toEqual({ error: { code: 'EVENT_NOT_FOUND', message: expect.any(String) } });
  });
});

describe('GET /events/:eventId/seats', () => {
  let db: Pool;
  beforeAll(() => {
    db = connect();
  });
  afterAll(() => db.end());

  test('returns all 500 seats in order', async () => {
    const eventId = await newEvent(db);
    const reply = await send('GET', `${PROXY}/events/${eventId}/seats`, { user: 'sara' });
    expect(reply.status).toBe(200);
    expect(reply.body).toHaveLength(500);
    expect(reply.body[0]).toEqual({ seatId: 'A-1-1', section: 'A', row: 1, number: 1, status: 'free' });
    expect(reply.body[10]).toEqual({ seatId: 'A-2-1', section: 'A', row: 2, number: 1, status: 'free' });
    expect(reply.body[499]).toEqual({ seatId: 'E-10-10', section: 'E', row: 10, number: 10, status: 'free' });
  });

  test('shows "releasing", which is internal, as held', async () => {
    const eventId = await newEvent(db);
    await db.query(`UPDATE seats SET status = 'releasing' WHERE event_id = $1 AND id = 'A-1-1'`, [eventId]);
    const reply = await send('GET', `${PROXY}/events/${eventId}/seats`, { user: 'sara' });
    expect(reply.body[0]).toMatchObject({ seatId: 'A-1-1', status: 'held' });
  });
});

describe('the X-User-Id header', () => {
  const url = `${PROXY}/events/summer-concert`;

  test.each([
    ['is missing', {}],
    ['is only spaces', { 'X-User-Id': '%20%20' }],
    ['has 51 letters', { 'X-User-Id': 'x'.repeat(51) }],
    ['has 51 Arabic letters', { 'X-User-Id': encodeURIComponent('س'.repeat(51)) }],
    ['contains a character that Postgres cannot store', { 'X-User-Id': 'sara%00' }],
  ])('400 INVALID_REQUEST when it %s', async (_, headers) => {
    const reply = await send('GET', url, { headers });
    expect(reply.status).toBe(400);
    expect(reply.body).toEqual({ error: { code: 'INVALID_REQUEST', message: expect.any(String) } });
  });

  test('accepts 50 Arabic letters, although they are 300 characters when encoded', async () => {
    expect((await send('GET', url, { user: 'س'.repeat(50) })).status).toBe(200);
  });

  test('accepts a name with a stray %', async () => {
    expect((await send('GET', url, { headers: { 'X-User-Id': '100%' } })).status).toBe(200);
  });
});

describe('errors that come from the framework', () => {
  test('an unknown address also uses our error format', async () => {
    const reply = await send('GET', `${PROXY}/nothing-here`, { user: 'sara' });
    expect(reply.status).toBe(404);
    expect(reply.body).toEqual({ error: { code: 'NOT_FOUND', message: expect.any(String) } });
  });
});
