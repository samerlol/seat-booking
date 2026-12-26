import assert from 'node:assert/strict';
import { test } from 'node:test';
import type { Me } from '../features/booking/api/booking-api.ts';
import { ranOut } from '../features/booking/model/ran-out.ts';

const hold = { holdId: 'old', seatIds: ['B-4-7'], expiresAt: '2027-01-01T10:10:00.000Z', fromWaitlist: false };
const BEFORE_THE_END = '2027-01-01T10:09:59.000Z';
const AFTER_THE_END = '2027-01-01T10:10:00.500Z';
const me = (part: Partial<Me>): Me => ({ activeHold: null, bookings: [], waitlist: [], serverTime: AFTER_THE_END, ...part });

test('a hold that is gone after its time ran out', () => {
  assert.equal(ranOut(hold, me({})), true);
});

test('also when an offer took its place at the same moment', () => {
  const offer = { ...hold, holdId: 'new', expiresAt: '2027-01-01T10:20:00.000Z', fromWaitlist: true };
  assert.equal(ranOut(hold, me({ activeHold: offer })), true);
});

test('not if it was booked, even if the page only hears about it later', () => {
  assert.equal(ranOut(hold, me({ bookings: [{ bookingId: 'b', seatIds: ['B-4-7'] }] })), false);
});

test('not if it is gone before its time, because then it was cancelled', () => {
  assert.equal(ranOut(hold, me({ serverTime: BEFORE_THE_END })), false);
});

test('not while it is still active, or if there was none', () => {
  assert.equal(ranOut(hold, me({ activeHold: hold, serverTime: BEFORE_THE_END })), false);
  assert.equal(ranOut(null, me({})), false);
});
