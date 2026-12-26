import { Inject, Injectable } from '@nestjs/common';
import { Database, type Tx } from '../../../infrastructure/database/database';
import { bySeatNumber } from '../../events/domain/seat';
import { SeatRepository } from '../../events/infrastructure/seat.repository';
import { IdempotencyService, type Answer, type ToAnswer } from '../../idempotency/application/idempotency.service';
import { RateLimiter } from '../../rate-limiting/application/rate-limiter';
import { checkCanConfirm } from '../domain/hold';
import { BookingRepository } from '../infrastructure/booking.repository';
import { HoldRepository } from '../infrastructure/hold.repository';
import { EarlyLimit } from './early-limit';

export interface ConfirmHoldRequest {
  holdId: string;
  userId: string;
  /** The Idempotency-Key, if the client sent one. */
  key: string | undefined;
  /** Only used to notice that a key was used for another request. */
  body: unknown;
}

@Injectable()
export class ConfirmHoldUseCase {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(EarlyLimit) private readonly earlyLimit: EarlyLimit,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
    @Inject(HoldRepository) private readonly holds: HoldRepository,
    @Inject(SeatRepository) private readonly seats: SeatRepository,
    @Inject(BookingRepository) private readonly bookings: BookingRepository,
  ) {}

  async execute({ holdId, userId, key, body }: ConfirmHoldRequest, toAnswer: ToAnswer): Promise<Answer> {
    await this.earlyLimit.check('confirm', userId, key);
    return this.db.transaction((tx) =>
      this.idempotency.answerOnce(tx, {
        userId,
        key,
        request: ['confirm', holdId, body],
        toAnswer,
        countRequest: () => this.rateLimiter.count('confirm', userId, key),
        run: () => this.book(tx, holdId, userId),
      }),
    );
  }

  /** Every check comes before the first write, because a refusal is saved and committed too. */
  private async book(tx: Tx, holdId: string, userId: string) {
    const hold = await this.holds.lockHoldAndSeatsForUpdate(tx, holdId);
    checkCanConfirm(hold, userId);

    await this.holds.markConfirmed(tx, hold.id);
    await this.seats.markBooked(tx, hold.eventId, hold.seatIds);
    const bookingId = await this.bookings.insertBooking(tx, hold.id);
    return { bookingId, seatIds: hold.seatIds.sort(bySeatNumber) };
  }
}
