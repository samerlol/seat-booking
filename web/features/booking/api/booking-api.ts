import { call } from '../../../shared/api-client.ts';

const EVENT_ID = 'summer-concert';

export interface Seat {
  seatId: string;
  section: string;
  row: number;
  number: number;
  status: 'free' | 'held' | 'booked' | 'mine';
}
export interface EventInfo {
  name: string;
  startsAt: string;
  timezone: string;
  sections: string[];
}
export interface Rules {
  maxSeatsPerHold: number;
  holdMinutes: number;
}
export interface WaitlistEntry {
  entryId: string;
  section: string;
  count: number;
  status: 'waiting' | 'offered';
  position: number | null;
  offer: { status: 'active' | 'expired' } | null;
}
export interface Me {
  activeHold: { holdId: string; seatIds: string[]; expiresAt: string; fromWaitlist: boolean } | null;
  bookings: { bookingId: string; seatIds: string[] }[];
  waitlist: WaitlistEntry[];
  serverTime: string;
}

export const getEvent = (user: string) => call<EventInfo>(user, 'GET', `/events/${EVENT_ID}`);
export const getRules = (user: string) => call<Rules>(user, 'GET', '/rules');
export const getSeats = (user: string) => call<Seat[]>(user, 'GET', `/events/${EVENT_ID}/seats`);
export const getMe = (user: string) => call<Me>(user, 'GET', '/me');

/** `key` is the Idempotency-Key. It makes sending the same request again safe. */
export const holdSeats = (user: string, seatIds: string[], key: string) =>
  call(user, 'POST', `/events/${EVENT_ID}/holds`, { body: { seatIds }, key });
export const confirmHold = (user: string, holdId: string, key: string) =>
  call(user, 'POST', `/holds/${holdId}/confirm`, { key });
export const cancelHold = (user: string, holdId: string) => call(user, 'DELETE', `/holds/${holdId}`);

export const joinWaitlist = (user: string, section: string, count: number) =>
  call(user, 'POST', `/events/${EVENT_ID}/waitlist`, { body: { section, count } });
export const leaveWaitlist = (user: string, entryId: string) => call(user, 'DELETE', `/waitlist/${entryId}`);
