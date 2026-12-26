import { Inject, Injectable } from '@nestjs/common';
import { eventNotFound, invalidRequest } from '../../../common/domain-error';
import { Database, type Tx } from '../../../infrastructure/database/database';
import { Jobs } from '../../../infrastructure/queue/job-queue';
import { EventRepository } from '../../events/infrastructure/event.repository';
import { SeatRepository } from '../../events/infrastructure/seat.repository';
import { IdempotencyService, type Answer, type ToAnswer } from '../../idempotency/application/idempotency.service';
import { RateLimiter } from '../../rate-limiting/application/rate-limiter';
import { activeHoldExists, seatUnavailable } from '../domain/hold.errors';
import { readSeatIds } from '../domain/seat-selection';
import { HoldRepository } from '../infrastructure/hold.repository';
import { ExpireHoldUseCase } from './expire-hold.use-case';

export interface CreateHoldRequest {
  eventId: string;
  userId: string;
  /** The Idempotency-Key, if the client sent one. */
  key: string | undefined;
  body: unknown;
}

interface NewHold {
  holdId: string;
  seatIds: string[];
  status: 'active';
  expiresAt: Date;
}

@Injectable()
export class CreateHoldUseCase {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(ExpireHoldUseCase) private readonly expireHold: ExpireHoldUseCase,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
    @Inject(EventRepository) private readonly events: EventRepository,
    @Inject(SeatRepository) private readonly seats: SeatRepository,
    @Inject(HoldRepository) private readonly holds: HoldRepository,
    @Inject(Jobs) private readonly jobs: Jobs,
  ) {}

  async execute(request: CreateHoldRequest, toAnswer: ToAnswer): Promise<Answer> {
    const { eventId, userId, key, body } = request;
    const checkLimit = () => this.rateLimiter.checkHoldRequest(userId);
    // Before anything else, so a refused request never needs a database connection. A request with a key may have
    // a saved answer, and that comes before the limit (D13). So its limit is checked inside the transaction.
    if (key === undefined) await checkLimit();

    // The user's last hold may be over without any worker having noticed yet.
    await this.expireHold.executeForUser(eventId, userId);

    let newHold: NewHold | undefined; // stays empty when a saved answer is given again
    const answer = await this.db.transaction((tx) =>
      this.idempotency.answerOnce(tx, {
        userId,
        key,
        request: ['hold', eventId, body],
        toAnswer,
        checkLimit: key === undefined ? undefined : checkLimit,
        run: async () => (newHold = await this.holdSeats(tx, request)),
      }),
    );
    if (newHold) this.jobs.expireHoldLater(newHold.holdId);
    return answer;
  }

  /**
   * Holds all the seats or none of them (R3). The order of the steps matters:
   * lock the seats, then check, then write. Every check must come before the first write, because a refusal
   * is saved under the Idempotency-Key and committed.
   */
  private async holdSeats(tx: Tx, { eventId, userId, body }: CreateHoldRequest): Promise<NewHold> {
    const seatIds = readSeatIds(body);

    // 1. Lock. Requests for the same seat now wait here, one behind the other.
    const seats = await this.seats.lockSeatsForUpdate(tx, eventId, seatIds);
    if (seats.length < seatIds.length) {
      if (!(await this.events.exists(tx, eventId))) throw eventNotFound();
      const known = new Set(seats.map((seat) => seat.id));
      throw invalidRequest(`Unknown seats: ${seatIds.filter((id) => !known.has(id)).join(', ')}`);
    }

    // 2. Check. This must come after the lock. The same user may have taken these seats while we waited.
    if (await this.holds.hasActiveHold(tx, eventId, userId)) throw activeHoldExists();
    const unavailable = seats.filter((seat) => seat.status !== 'free').map((seat) => seat.id);
    if (unavailable.length > 0) throw seatUnavailable(unavailable);

    // 3. Write. There is no new hold if the same user got other seats at this moment (R2).
    const hold = await this.holds.insertActiveHold(tx, eventId, userId);
    if (!hold) throw activeHoldExists();
    await this.holds.insertHoldSeats(tx, hold.id, eventId, seatIds);
    await this.seats.markHeld(tx, eventId, seatIds);

    return { holdId: hold.id, seatIds, status: 'active', expiresAt: hold.expiresAt };
  }
}
