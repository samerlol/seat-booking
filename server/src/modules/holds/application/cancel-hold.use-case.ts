import { Inject, Injectable } from '@nestjs/common';
import { Database } from '../../../infrastructure/database/database';
import { Jobs } from '../../../infrastructure/queue/job-queue';
import { checkCanCancel } from '../domain/hold';
import { HoldRepository } from '../infrastructure/hold.repository';
import { ReleaseHold } from './release-hold';

@Injectable()
export class CancelHoldUseCase {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(HoldRepository) private readonly holds: HoldRepository,
    @Inject(ReleaseHold) private readonly releaseHold: ReleaseHold,
    @Inject(Jobs) private readonly jobs: Jobs,
  ) {}

  async execute(holdId: string, userId: string): Promise<void> {
    const sections = await this.db.transaction(async (tx) => {
      await this.holds.lockSectionsOfHoldForUpdate(tx, holdId);
      const hold = await this.holds.lockHoldAndSeatsForUpdate(tx, holdId);
      checkCanCancel(hold, userId);
      return this.releaseHold.release(tx, hold, 'cancelled');
    });
    this.jobs.serveWaitlistSoon(sections);
  }
}
