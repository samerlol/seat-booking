import { Body, Controller, Delete, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { UserId } from './user-id';
import { joinWaitlist, leaveWaitlist } from './waitlist';

@Controller()
export class WaitlistController {
  constructor(@Inject(DataSource) private readonly db: DataSource) {}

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
