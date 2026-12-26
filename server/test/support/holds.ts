import type { Pool } from 'pg';
import { PROXY, send } from './api';
import { waitUntil } from './wait';

const withKey = (key?: string): Record<string, string> => (key === undefined ? {} : { 'Idempotency-Key': key });

export const hold = (eventId: string, user: string, seatIds: string[], api = PROXY, key?: string) =>
  send('POST', `${api}/events/${eventId}/holds`, { user, headers: withKey(key), body: { seatIds } });
export const confirm = (holdId: string, user: string, api = PROXY, key?: string) =>
  send('POST', `${api}/holds/${holdId}/confirm`, { user, headers: withKey(key) });
export const cancel = (holdId: string, user: string, api = PROXY) =>
  send('DELETE', `${api}/holds/${holdId}`, { user });
export const me = async (user: string) => (await send('GET', `${PROXY}/me`, { user })).body;

export async function seatStatus(eventId: string, seatId: string, user = 'somebody'): Promise<string> {
  const { body } = await send('GET', `${PROXY}/events/${eventId}/seats`, { user });
  return body.find((seat: any) => seat.seatId === seatId).status;
}

/** SQL that moves a hold in time, so that it expires `$2` milliseconds from now. */
export const MOVE_EXPIRY = `
  UPDATE holds SET expires_at = moved.at, created_at = moved.at - interval '10 minutes'
  FROM (SELECT clock_timestamp() + $2 * interval '1 millisecond' AS at) AS moved WHERE id = $1`;

export async function holdStatus(db: Pool, holdId: string): Promise<string> {
  return (await db.query(`SELECT status FROM holds WHERE id = $1`, [holdId])).rows[0].status;
}

export function waitUntilEnded(db: Pool, holdId: string): Promise<void> {
  return waitUntil('the hold to end', async () => {
    const status = await holdStatus(db, holdId);
    return { done: status !== 'active', saw: status };
  });
}
