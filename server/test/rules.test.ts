import { HOLD_MINUTES, MAX_SEATS_PER_HOLD } from '../src/config/rules';
import { PROXY, send } from './support/api';

test('GET /rules gives the page its numbers, without a user, because they are the same for everyone', async () => {
  const reply = await send('GET', `${PROXY}/rules`);
  expect(reply.status).toBe(200);
  expect(reply.body).toEqual({ maxSeatsPerHold: MAX_SEATS_PER_HOLD, holdMinutes: HOLD_MINUTES });
});
