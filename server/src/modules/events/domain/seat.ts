/** "releasing" is internal: the seats are not for sale until a worker has checked the waitlist. Users see "held". */
export type SeatStatus = 'free' | 'held' | 'releasing' | 'booked';

/** B-4-9 comes before B-4-10. */
export const bySeatNumber = (a: string, b: string) => a.localeCompare(b, 'en', { numeric: true });
