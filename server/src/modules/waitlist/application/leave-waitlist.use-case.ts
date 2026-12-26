import { Inject, Injectable } from '@nestjs/common';
import { Database } from '../../../infrastructure/database/database';
import { entryNotFound, entryNotWaiting } from '../domain/waitlist.errors';
import { WaitlistRepository } from '../infrastructure/waitlist.repository';

@Injectable()
export class LeaveWaitlistUseCase {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(WaitlistRepository) private readonly waitlist: WaitlistRepository,
  ) {}

  /** Needs no transaction: the one UPDATE does it, and the rest only finds the right answer. */
  async execute(entryId: string, userId: string): Promise<void> {
    if (await this.waitlist.cancelWaitingEntry(this.db, entryId, userId)) return;
    const status = await this.waitlist.findStatus(this.db, entryId, userId);
    if (!status) throw entryNotFound();
    if (status === 'offered') throw entryNotWaiting();
  }
}
