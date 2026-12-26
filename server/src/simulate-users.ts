import { randomUUID } from 'node:crypto';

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

/**
 * All users start at the same moment. Each one looks at the seat map, tries to hold 1 to 4 random free seats,
 * and confirms if that worked. Nobody tries a second time.
 */
export async function simulateUsers(api: string, eventId: string, users: number): Promise<Simulation> {
  const run = randomUUID();
  const result: Simulation = { replies: [], confirmedSeats: 0 };

  async function simulateUser(userId: string): Promise<void> {
    const seats: { seatId: string; status: string }[] | null = await send('GET', `/events/${eventId}/seats`);
    if (!seats) return;
    const free = seats.filter((seat) => seat.status === 'free');
    if (free.length === 0) return;
    const seatIds = pickRandom(free, 1 + Math.floor(Math.random() * 4)).map((seat) => seat.seatId);
    const hold = await send('POST', `/events/${eventId}/holds`, { seatIds });
    if (!hold) return;
    const booking = await send('POST', `/holds/${hold.holdId}/confirm`);
    if (booking) result.confirmedSeats += booking.seatIds.length;

    /** Returns the body, or null if the request failed. Every request is written down with its time. */
    async function send(method: string, path: string, body?: object): Promise<any> {
      const start = performance.now();
      let answer: any = null;
      let error: string | undefined;
      try {
        const response = await fetch(api + path, {
          method,
          headers: { 'X-User-Id': userId, 'Content-Type': 'application/json' },
          body: body && JSON.stringify(body),
        });
        answer = await response.json().catch(() => null); // the proxy's own errors are not JSON
        if (!response.ok) error = answer?.error?.code ?? `HTTP_${response.status}`;
      } catch {
        error = 'NO_ANSWER';
      }
      result.replies.push({ ms: performance.now() - start, error });
      return error ? null : answer;
    }
  }

  await Promise.all(Array.from({ length: users }, (_, i) => simulateUser(`user-${i + 1}-${run}`)));
  return result;
}

function pickRandom<T>(items: T[], count: number): T[] {
  const rest = [...items];
  const picked: T[] = [];
  while (picked.length < count && rest.length > 0) {
    picked.push(...rest.splice(Math.floor(Math.random() * rest.length), 1));
  }
  return picked;
}
