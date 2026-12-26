import { Controller, Get, Inject } from '@nestjs/common';
import { UserId } from '../../../common/http/current-user.decorator';
import { Database } from '../../../infrastructure/database/database';
import { AccountRepository } from '../infrastructure/account.repository';

@Controller('me')
export class AccountController {
  constructor(
    @Inject(Database) private readonly db: Database,
    @Inject(AccountRepository) private readonly accounts: AccountRepository,
  ) {}

  @Get()
  me(@UserId() userId: string) {
    // One snapshot for all the queries. Otherwise a hold confirmed in between could be missing from both lists.
    return this.db.snapshot(async (tx) => ({
      activeHold: await this.accounts.findActiveHold(tx, userId),
      bookings: await this.accounts.findBookings(tx, userId),
      waitlist: await this.accounts.findWaitlist(tx, userId),
      serverTime: await this.accounts.readClock(tx),
    }));
  }
}
