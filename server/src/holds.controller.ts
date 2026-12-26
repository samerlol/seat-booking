import { Body, Controller, Delete, HttpCode, Inject, Param, Post } from '@nestjs/common';
import { DataSource } from 'typeorm';
import { createHold } from './create-hold';
import { cancelHold, confirmHold } from './end-hold';
import { Jobs } from './jobs';
import { UserId } from './user-id';

@Controller()
export class HoldsController {
  constructor(
    @Inject(DataSource) private readonly db: DataSource,
    @Inject(Jobs) private readonly jobs: Jobs,
  ) {}

  @Post('events/:eventId/holds')
  async create(@UserId() userId: string, @Param('eventId') eventId: string, @Body() body: unknown) {
    const hold = await createHold(this.db, eventId, userId, body);
    this.jobs.expireHoldLater(hold.holdId);
    return hold;
  }

  @Post('holds/:holdId/confirm')
  @HttpCode(200)
  confirm(@UserId() userId: string, @Param('holdId') holdId: string) {
    return confirmHold(this.db, holdId, userId);
  }

  @Delete('holds/:holdId')
  @HttpCode(204)
  cancel(@UserId() userId: string, @Param('holdId') holdId: string) {
    return cancelHold(this.db, holdId, userId);
  }
}
