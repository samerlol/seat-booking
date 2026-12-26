import { holdExpired, holdNotActive, holdNotFound } from './hold.errors';

export type HoldStatus = 'active' | 'confirmed' | 'expired' | 'cancelled';

/** A hold as it was read while it and its seats were locked, so nothing about it can change any more. */
export interface LockedHold {
  id: string;
  eventId: string;
  userId: string;
  status: HoldStatus;
  /** The expiry time has passed. The hold is over, even if its status is still "active". */
  overdue: boolean;
  seatIds: string[];
}

// The three ways a hold can end. Only an active hold can, so whoever locks it first wins (R5).

/** active -> confirmed */
export function checkCanConfirm(hold: LockedHold | null, userId: string): asserts hold is LockedHold {
  if (!hold || hold.userId !== userId) throw holdNotFound();
  if (hold.status === 'expired' || (hold.status === 'active' && hold.overdue)) throw holdExpired();
  if (hold.status !== 'active') throw holdNotActive();
}

/** active -> cancelled */
export function checkCanCancel(hold: LockedHold | null, userId: string): asserts hold is LockedHold {
  if (!hold || hold.userId !== userId) throw holdNotFound();
  if (hold.status !== 'active' || hold.overdue) throw holdNotActive();
}

/** active -> expired */
export function canExpire(hold: LockedHold | null): hold is LockedHold {
  return hold !== null && hold.status === 'active' && hold.overdue;
}
