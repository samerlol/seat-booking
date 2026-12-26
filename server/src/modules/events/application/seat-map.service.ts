import { Inject, Injectable } from '@nestjs/common';
import { eventNotFound } from '../../../common/domain-error';
import { Database } from '../../../infrastructure/database/database';
import type { SeatOnMap } from '../domain/seat';
import { SeatRepository } from '../infrastructure/seat.repository';

/** How old the shared part of a seat map can get. */
const COPY_MS = 500;

/**
 * Every open page asks for the seat map every second, and it is almost the same for everyone. So each API reads
 * it only once for all requests that come within half a second.
 * Only for looking: holding a seat never uses this copy, it locks the seats and reads them again.
 */
@Injectable()
export class SeatMapService {
  /** A copy is in here from the moment its query starts, so requests that arrive meanwhile wait for the same one. */
  private readonly copies = new Map<string, Promise<SeatOnMap[]>>();

  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(SeatRepository) private readonly seats: SeatRepository,
  ) {}

  async getSeatMap(eventId: string, userId: string): Promise<SeatOnMap[]> {
    const shared = await this.getCopy(eventId);
    // After the copy, never before or together with it: then this is always the newer one, also for seats that
    // the user has just cancelled, booked or lost.
    const own = await this.seats.findSeatsOfUser(this.db, eventId, userId);
    const newer = new Map(own.map((seat) => [seat.seatId, seat.status]));
    return shared.map((seat) => ({ ...seat, status: newer.get(seat.seatId) ?? seat.status }));
  }

  private getCopy(eventId: string): Promise<SeatOnMap[]> {
    const existing = this.copies.get(eventId);
    if (existing) return existing;

    const start = performance.now();
    const copy = this.readSeats(eventId);
    this.copies.set(eventId, copy);
    const forget = () => this.copies.delete(eventId);
    // A failed query or an unknown event is forgotten at once. The time counts from the start of the query,
    // because that is how old the seats are.
    copy.then(() => setTimeout(forget, COPY_MS - (performance.now() - start)).unref(), forget);
    return copy;
  }

  private async readSeats(eventId: string): Promise<SeatOnMap[]> {
    const seats = await this.seats.findSeats(this.db, eventId);
    if (seats.length === 0) throw eventNotFound();
    return seats;
  }
}
