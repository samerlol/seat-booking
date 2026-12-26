export interface Reply {
  /** Response time in milliseconds. */
  ms: number;
  /** Why the request failed, for example SEAT_UNAVAILABLE. Undefined if it worked. */
  error?: string;
}

export interface Simulation {
  replies: Reply[];
  /** Seats that users were told they have booked. */
  confirmedSeats: number;
}

export async function simulateUsers(_api: string, _eventId: string, _users: number, _withinMs: number): Promise<Simulation> {
  throw new Error('Not written yet');
}
