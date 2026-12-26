import { Body, Controller, Delete, HttpCode, Inject, Ip, Param, Post } from '@nestjs/common';
import { UserId } from '../../../common/http/current-user.decorator';
import { EventId } from '../../../common/http/event-id.decorator';
import { JoinWaitlistUseCase, type JoinedWaitlist } from '../application/join-waitlist.use-case';
import { LeaveWaitlistUseCase } from '../application/leave-waitlist.use-case';

@Controller()
export class WaitlistController {
  constructor(
    @Inject(JoinWaitlistUseCase) private readonly joinWaitlist: JoinWaitlistUseCase,
    @Inject(LeaveWaitlistUseCase) private readonly leaveWaitlist: LeaveWaitlistUseCase,
  ) {}

  @Post('events/:eventId/waitlist')
  join(
    @UserId() userId: string,
    @Ip() address: string,
    @EventId() eventId: string,
    @Body() body: unknown,
  ): Promise<JoinedWaitlist> {
    return this.joinWaitlist.execute(eventId, userId, address, body);
  }

  @Delete('waitlist/:entryId')
  @HttpCode(204)
  leave(@UserId() userId: string, @Param('entryId') entryId: string): Promise<void> {
    return this.leaveWaitlist.execute(entryId, userId);
  }
}
