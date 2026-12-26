import { API_1, send } from './support/api';

/** Postgres can't store a NUL character. nginx refuses such an address by itself, so this calls the API directly. */
const EVENT = `${API_1}/events/summer%00concert`;

test.each([
  ['GET', EVENT, undefined],
  ['GET', `${EVENT}/seats`, undefined],
  ['POST', `${EVENT}/holds`, { seatIds: ['B-4-7'] }],
  ['POST', `${EVENT}/waitlist`, { section: 'B', count: 1 }],
])('404 EVENT_NOT_FOUND for an event id with a NUL character: %s %s', async (method, url, body) => {
  const reply = await send(method, url, { user: 'sara', body });
  expect(reply.status).toBe(404);
  expect(reply.body).toEqual({ error: { code: 'EVENT_NOT_FOUND', message: 'This event does not exist' } });
});
