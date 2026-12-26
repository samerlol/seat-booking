import { Inject, Injectable } from '@nestjs/common';
import { Database } from '../../../infrastructure/database/database';
import { Jobs } from '../../../infrastructure/queue/job-queue';
import { canExpire } from '../domain/hold';
import { HoldRepository } from '../infrastructure/hold.repository';
import { ReleaseHold } from './release-hold';

@Injectable()
export class ExpireHoldUseCase {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(HoldRepository) private readonly holds: HoldRepository,
    @Inject(ReleaseHold) private readonly releaseHold: ReleaseHold,
    @Inject(Jobs) private readonly jobs: Jobs,
  ) {}

  /** Does nothing if the hold is not overdue or has already ended, so it is safe to run early or twice. */
  async execute(holdId: string): Promise<void> {
    const sections = await this.db.transaction(async (tx) => {
      await this.holds.lockSectionsOfHoldForUpdate(tx, holdId);
      const hold = await this.holds.lockHoldAndSeatsForUpdate(tx, holdId);
      return canExpire(hold) ? this.releaseHold.release(tx, hold, 'expired') : [];
    });
    this.jobs.serveWaitlistSoon(sections);
  }

  /** If the user's hold is overdue but no worker has noticed yet, expire it now. */
  async executeForUser(eventId: string, userId: string): Promise<void> {
    const holdId = await this.holds.findOverdueHoldId(this.db, eventId, userId);
    if (holdId) await this.execute(holdId);
  }
}
