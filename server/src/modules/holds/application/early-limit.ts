import { Inject, Injectable } from '@nestjs/common';
import { Database } from '../../../infrastructure/database/database';
import { IdempotencyService } from '../../idempotency/application/idempotency.service';
import { RateLimiter, type LimitedAction } from '../../rate-limiting/application/rate-limiter';
import { UsersPerAddress } from '../../rate-limiting/application/users-per-address';

@Injectable()
export class EarlyLimit {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(IdempotencyService) private readonly idempotency: IdempotencyService,
    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
    @Inject(UsersPerAddress) private readonly usersPerAddress: UsersPerAddress,
  ) {}

  /** Comes before check(), so that a refused name doesn't use up one of its own requests. */
  async checkAddress(address: string, userId: string, key: string | undefined): Promise<void> {
    const refusal = await this.usersPerAddress.admit(address, userId);
    if (refusal && !(key !== undefined && (await this.idempotency.hasSavedAnswer(this.db, userId, key)))) throw refusal;
  }

  /**
   * Comes before anything else, so that a refused request never opens a transaction. With a key, a saved answer
   * comes before the limit (D13). So this only looks: the request is counted later, after its key was claimed.
   */
  async check(action: LimitedAction, userId: string, key: string | undefined): Promise<void> {
    if (key === undefined) return this.rateLimiter.count(action, userId);
    const refusal = await this.rateLimiter.peek(action, userId, key);
    if (refusal && !(await this.idempotency.hasSavedAnswer(this.db, userId, key))) throw refusal;
  }
}
