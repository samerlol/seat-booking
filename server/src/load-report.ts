import type { Db } from './create-event';

export function percentile95(_values: number[]): number {
  throw new Error('Not written yet');
}

export async function countSeats(_db: Db, _eventId: string): Promise<{ booked: number; doubleBooked: number }> {
  throw new Error('Not written yet');
}
