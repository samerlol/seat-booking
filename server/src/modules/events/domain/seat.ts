/** "releasing" is internal: the seats are not for sale until a worker has checked the waitlist. Users see "held". */
export type SeatStatus = 'free' | 'held' | 'releasing' | 'booked';

export interface SeatPosition {
  id: string;
  row: number;
  number: number;
}

/** A seat as one user sees it. "mine" is a seat in the user's own active hold. */
export interface SeatOnMap {
  seatId: string;
  section: string;
  row: number;
  number: number;
  status: 'free' | 'held' | 'mine' | 'booked';
}

/** B-4-9 comes before B-4-10. */
export const bySeatNumber = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });
