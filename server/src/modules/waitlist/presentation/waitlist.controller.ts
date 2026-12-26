import { Body, Controller, Delete, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { UserId } from '../../../common/http/current-user.decorator';
import { Database } from '../../../infrastructure/database/database';
import { joinWaitlist, leaveWaitlist } from '../application/waitlist';

@Controller()
export class WaitlistController {
  constructor(@Inject(Database) private readonly db: Database) {}

  @Post('events/:eventId/waitlist')
  join(@UserId() userId: string, @Param('eventId') eventId: string, @Body() body: unknown) {
    return joinWaitlist(this.db, eventId, userId, body);
  }

  @Delete('waitlist/:entryId')
  @HttpCode(204)
  leave(@UserId() userId: string, @Param('entryId') entryId: string) {
    return leaveWaitlist(this.db, entryId, userId);
  }
}
