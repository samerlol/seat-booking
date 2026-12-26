import { Inject, Injectable } from '@nestjs/common';
import { eventNotFound, invalidRequest } from '../../../common/domain-error';
import { Database } from '../../../infrastructure/database/database';
import { EventRepository } from '../../events/infrastructure/event.repository';
import { SectionRepository } from '../../events/infrastructure/section.repository';
import { RateLimiter } from '../../rate-limiting/application/rate-limiter';
import { UsersPerAddress } from '../../rate-limiting/application/users-per-address';
import { readWaitlistRequest } from '../domain/waitlist-request';
import { alreadyOnWaitlist } from '../domain/waitlist.errors';
import { WaitlistRepository } from '../infrastructure/waitlist.repository';

export interface JoinedWaitlist {
  entryId: string;
  section: string;
  count: number;
  status: 'waiting';
  position: number;
}

@Injectable()
export class JoinWaitlistUseCase {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(RateLimiter) private readonly rateLimiter: RateLimiter,
    @Inject(UsersPerAddress) private readonly usersPerAddress: UsersPerAddress,
    @Inject(EventRepository) private readonly events: EventRepository,
    @Inject(SectionRepository) private readonly sections: SectionRepository,
    @Inject(WaitlistRepository) private readonly waitlist: WaitlistRepository,
  ) {}

  async execute(eventId: string, userId: string, address: string, body: unknown): Promise<JoinedWaitlist> {
    const refusal = await this.usersPerAddress.admit(address, userId);
    if (refusal) throw refusal;
    await this.rateLimiter.count('join', userId);
    return this.db.transaction(async (tx) => {
      const request = readWaitlistRequest(body);
      const { section, count } = request;

      // People join one at a time, so seq follows the order of the commits and nobody is told the same position twice.
      if (!(await this.sections.lockSectionForUpdate(tx, { eventId, section }))) {
        throw (await this.events.exists(tx, eventId)) ? invalidRequest(`There is no section ${section}`) : eventNotFound();
      }

      const entryId = await this.waitlist.insertEntry(tx, eventId, userId, request);
      if (!entryId) throw alreadyOnWaitlist(section);
      // This entry is the newest, so its position is the number of people waiting.
      const position = await this.waitlist.countWaiting(tx, { eventId, section });
      return { entryId, section, count, status: 'waiting', position };
    });
  }
}
