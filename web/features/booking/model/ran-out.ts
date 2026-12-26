import type { Me } from '../api/booking-api.ts';

/** Did the hold we saw last run out? Then the user must be told, because it just disappears from /me. */
export function ranOut(before: Me['activeHold'], me: Me): boolean {
  if (!before || before.holdId === me.activeHold?.holdId) return false;
  const timeIsOver = Date.parse(before.expiresAt) <= Date.parse(me.serverTime);
  const isBooked = me.bookings.some((booking) => booking.seatIds.includes(before.seatIds[0]!));
  return timeIsOver && !isBooked;
}
